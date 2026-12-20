# SPDX-License-Identifier: AGPL-3.0-only
"""Offline browser regression for split and batch exports.

Requires Python 3.10+, Playwright, Chrome with AVC/AAC WebCodecs and FFmpeg
(including ffprobe, libx264, aac and lavfi). Does not start the application
server, contact accounts or read existing clips. All fixtures are temporary.
"""
import argparse
import array
import json
import math
import mimetypes
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

WEB = Path(__file__).resolve().parents[1] / '网页'
ORIGIN = 'http://127.0.0.1:8867'
CASES = ['split', 'contiguous', 'retry', 'mixed', 'batch']


def check(ok, reason):
    if not ok:
        raise AssertionError(reason)


def source(folder, number):
    """12 s of moving frames. A ten-bit strip tags the source and frame number."""
    film = folder / f'clip-{number}.mp4'
    if film.exists():
        return film
    draw = ['drawbox=0:0:iw:72:black:t=fill']
    for bit in range(10):
        draw.append(f"drawbox={16 + bit * 60}:8:48:56:white:t=fill:"
                    f"enable='mod(floor((n+{number*512})/{2**bit}),2)'")
    tone = f'(300+100*floor(t)+{number*1500})'
    subprocess.run([
        'ffmpeg', '-nostdin', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=12',
        '-f', 'lavfi', '-i', f'aevalsrc=0.35*sin(2*PI*{tone}*t):s=48000:d=12',
        '-vf', ','.join(draw), '-c:v', 'libx264', '-g', '60', '-crf', '16',
        '-preset', 'veryfast', '-threads', '2', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', str(film)
    ], check=True)
    return film


def serve(route):
    req = route.request
    if not req.url.startswith(ORIGIN + '/'):
        return route.abort()
    path = urlparse(req.url).path
    if req.method == 'POST' and path == '/api/session':
        return route.fulfill(json={'token': 'test'})
    if req.method == 'POST' and path == '/api/info':
        return route.fulfill(json={'jobs': []})
    file = WEB / (path[1:] or 'index.html')
    if (req.method != 'GET' or file.parent != WEB or file.is_symlink() or
            file.suffix not in ('.html', '.js', '.css', '.svg') or not file.is_file()):
        return route.abort()
    mime = mimetypes.guess_type(str(file))[0]
    return route.fulfill(body=file.read_bytes(), content_type=mime + '; charset=utf-8')


def build(page, folder, case):
    files = [source(folder, 0)]
    if case in ('mixed', 'batch'):
        files.append(source(folder, 1))
    role = 1 if case in ('batch', 'retry') else 0
    page.locator('#roles .portal .enter').nth(role).click()
    page.locator('#local').set_input_files(files)
    page.locator(f'#clips .clip:nth-child({len(files)})').wait_for()
    page.locator('#style').select_option('none')
    page.locator('#title').fill('')
    if case == 'batch':
        page.locator('#target').select_option('6')
        page.locator('#draft').click()
        return [(0, 4.5, 7.5), (1, 4.5, 7.5)]
    if case == 'mixed':
        positions = [2, 5, 7, 13, 15, 18]
        removed = [7, 6, 4, 3, 1]
        expected = [(0, 0, 2), (1, 1, 3), (0, 5, 7)]
    elif case == 'contiguous':
        positions = [.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6]
        removed = [9]
        expected = [(0, a, b) for a, b in zip([0] + positions, positions)]
    else:
        positions = list(range(1, 12))
        removed = [11, 9, 7, 5, 3, 1]
        expected = [(0, i, i + 1) for i in range(0, 12, 2)]
    clips = page.locator('#clips .clip')
    for position in positions:
        page.locator('#seek').evaluate(
            '(e,t)=>{e.value=t;e.dispatchEvent(new Event("input",{bubbles:true}))}', position)
        count = clips.count()
        page.locator('#split').click()
        check(clips.count() == count + 1, f'cut failed at {position}')
    for i in removed:
        clips.nth(i).locator('[aria-label="移除"]').click()
    if case in ('retry', 'mixed'):
        clips.nth(2).locator('[aria-label="前移"]').click()
    if case == 'retry':
        expected[1], expected[2] = expected[2], expected[1]
        page.locator('#record').click()
        page.locator('#hint:has-text("正在逐帧导出")').wait_for()
        page.locator('#record').click()
        page.locator('#record:has-text("导出样片")').wait_for()
        check(not page.locator('#get').is_visible(), 'canceled result leaked')
    return expected


def download(page, selector):
    with page.expect_download() as result:
        page.locator(selector).click()
    return result.value.path()


def verify(movie, expected):
    streams = json.loads(subprocess.check_output([
        'ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,duration',
        '-of', 'json', str(movie)
    ]))
    check(abs(float(streams['format']['duration']) - 6) < .001, streams)
    check(sorted(s['codec_type'] for s in streams['streams']) == ['audio', 'video'], streams)
    check(all(abs(float(s['duration']) - 6) < .001 for s in streams['streams']), streams)
    raw = ['ffmpeg', '-v', 'error', '-nostdin', '-xerror', '-i', str(movie)]
    frames = subprocess.check_output(raw + [
        '-vf', 'scale=160:90', '-fps_mode', 'passthrough', '-enc_time_base:v', 'demux',
        '-pix_fmt', 'gray', '-f', 'rawvideo', '-'
    ])
    wanted = [k * 512 + i for k, a, b in expected for i in range(round(30*a), round(30*b))]
    check(len(wanted) == 180 and len(frames) == len(wanted)*14400, 'wrong frame count')
    for i, code in enumerate(wanted):
        seen = sum((1 << j) for j in range(10) if frames[i*14400 + 6*160 + 10 + j*15] > 127)
        check(seen == code, f'frame {i}: expected {code}, got {seen}')
    audio = array.array('h', subprocess.check_output(raw + [
        '-map', '0:a:0', '-ac', '1', '-ar', '24000', '-f', 's16le', '-'
    ]))
    check(len(audio) >= 6 * 24000 - 24, 'audio tail missing')
    for j in range(0, 6*24000, 240):
        check(max(abs(value) for value in audio[j:j+240]) > 150, f'quiet at sample {j}')
    # Match the audible frequency in each quarter-second to the intended source.
    for i in range(24):
        code = wanted[math.floor((i + .5) * 7.5)]
        hz = 300 + 1500 * (code // 512) + 100 * ((code % 512) // 30)
        mid = i * 6000 + 3000
        signal = audio[mid-1200:mid+1200]
        actual = 10 * sum(a < 0 <= b for a, b in zip(signal, signal[1:]))
        check(abs(actual - hz) <= 12, f'audio window {i}: expected {hz} Hz, got {actual}')


def run(browser, folder, case):
    context = browser.new_context(accept_downloads=True, service_workers='block',
                                  viewport={'width': 1440, 'height': 810}, locale='zh-CN')
    try:
        context.route('**/*', serve)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.goto(ORIGIN + '/')
        expected = build(page, folder, case)
        before = json.loads(download(page, '#job').read_text())
        timeline = [(c['source'], c['in'], c['out']) for c in before['clips']]
        check(timeline == [(f'clip-{i}.mp4', a, b) for i, a, b in expected], timeline)
        page.locator('#record').click()
        page.locator('#get').wait_for(timeout=180000)
        check('逐帧导出' in page.locator('#hint').inner_text(), 'WebCodecs export unavailable')
        check('未审草稿' in page.locator('#get').get_attribute('download'), 'unverified file marked as accepted')
        check(not page.locator('#allowReview').is_checked(), 'review consent preselected')
        page.locator('#runReview').click()
        check('授权' in page.locator('#reviewMessage').inner_text(), 'missing consent not blocked')
        movie = download(page, '#get')
        check(before == json.loads(download(page, '#job').read_text()), 'timeline changed')
        verify(movie, expected)
        check(not errors, errors)
        print(case, 'OK: 6.000 s, 180 source frames, 24 audio windows', flush=True)
    finally:
        context.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cases', nargs='*', help=', '.join(CASES))
    args = parser.parse_args()
    if any(c not in CASES for c in args.cases):
        parser.error('unknown case')
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome', headless=True,
                                            args=['--disable-gpu', '--autoplay-policy=no-user-gesture-required'])
        try:
            for case in args.cases or CASES:
                run(browser, Path(tmp), case)
        finally:
            browser.close()


if __name__ == '__main__':
    main()
