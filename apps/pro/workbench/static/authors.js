'use strict';
title.authorsPage = '作者库';
subtitles.authorsPage = '查看本地记录的发帖人、评论人和作者资料';
const authorView = {q:'', region:'', source:'', status:'', role:'', dataStatus:'', selectedId:'', page:0, scroll:0};
const authorPageSize = 50;

function authorRegionStatus(author) {
  const attempt = {failed:'采集失败', verification:'需验证', paused:'已暂停', queued:'排队中', running:'采集中'}[author.status];
  if (attempt) return attempt;
  if (author.profile_status === 'undisclosed') return '未公开';
  if (author.profile_status === 'collected' && author.region) return '已采集';
  return '未采集';
}

function authorIpLocations(){return XhsLocal.locations(state);}

function authorRows(locations) {
  return (state.authors || []).filter(a =>
    [a.name,a.id,...(a.aliases || [])].join(' ').includes(authorView.q) &&
    (!authorView.region || (locations.get(a.id).region || '').includes(authorView.region)) &&
    (!authorView.source || locations.get(a.id).source === authorView.source) &&
    (!authorView.status || authorRegionStatus(a) === authorView.status) &&
    (!authorView.role || (a.roles || []).includes(authorView.role)) &&
    (!authorView.dataStatus || locations.get(a.id).status===authorView.dataStatus));
}

function authorDetail(author, ip) {
  const posts = state.notes.filter(n => n.author_id === author.id);
  const comments = state.comments.filter(c => c.user_id === author.id);
  const locations = ip.records;
  return `<section class="panel stack"><div class="split"><h3>${esc(author.name || author.id)}</h3>
    ${button('返回作者列表','authors-back')}</div>
    <p>用户 ID ${esc(author.id)} · ${esc((author.roles || []).join(' / ') || '角色未记录')}</p>
    <p>历史昵称 ${esc((author.aliases || []).join('、') || '无')} · 首次记录 ${esc(author.first_seen || '未记录')}</p>
    <p>IP 属地 ${esc(ip.region || '—')} · IP 来源 ${esc(ip.source || '—')} · 记录时间 ${esc(readableTime(ip.at || '历史记录，时间未知'))}</p>
    <p class="tiny">主页核验状态 · ${esc(authorRegionStatus(author))} · ${esc(readableTime(author.checked_at || '未记录'))}</p>
    ${author.error ? `<p>${esc(author.error)}</p>` : ''}
    ${author.bio ? `<p>${esc(author.bio)}</p>` : ''}${author.stats ? `<p>${esc(author.stats)}</p>` : ''}
    <p class="tiny">属地数据状态：${esc(ip.status)}。仅汇总本地记录，缺失属地不会自动采集。</p><h3>属地记录（${locations.length}）</h3>
    <div class="table-wrap"><table><thead><tr><th>来源</th><th>属地</th><th>状态</th><th>采集时间</th></tr></thead><tbody>
    ${locations.map(record => `<tr><td>${esc(record.source)} <small>${esc(note((record.record_id||'').split(':')[0])?.title || '')}</small></td>
      <td>${esc(record.region || '—')}</td><td>${esc(record.status)}</td><td>${esc(readableTime(record.at || '历史记录，时间未知'))}</td></tr>`).join('') || '<tr><td colspan="4">暂无属地记录</td></tr>'}
    </tbody></table></div>
    <h3>本地作品（${posts.length}）</h3>
    ${posts.map(n => `<article class="receipt"><strong>${esc(n.title)}</strong><p>${esc(n.text || '')}</p>
      <small>${esc(readableTime(n.published_at || ''))} · 本地已收录 ${Number(n.collected_count || 0)} 条评论</small></article>`).join('') || '<p>暂无这位用户发布的本地作品。</p>'}
    <h3>本地评论（${comments.length}）</h3>
    ${comments.map(c => `<article class="receipt"><strong>${esc(note(c.note_id)?.title || '来源作品未记录')}</strong>
      <p>${esc(c.text || '')}</p><small>${esc(c.kind)} · ${esc(c.displayed_time || '')} · 评论属地 ${esc(c.comment_region || c.comment_region_status || '未采集')}</small>${commentImages(c, true)}</article>`).join('') || '<p>暂无这位用户的本地评论。</p>'}
    </section>`;
}

function authorsPage() {
  const selected = (state.authors || []).find(a => a.id === authorView.selectedId);
  const locations = authorIpLocations();
  if (selected) return authorDetail(selected, locations.get(selected.id));
  const rows = authorRows(locations);
  const lastPage = Math.max(0, Math.ceil(rows.length / authorPageSize) - 1);
  authorView.page = Math.min(authorView.page, lastPage);
  const visible = rows.slice(authorView.page * authorPageSize, (authorView.page+1) * authorPageSize);
  const options = (values, current) => '<option value="">不限</option>' + opts(values,current);
  return `<div class="stack"><section class="panel stack"><div class="tools">
    <label>昵称 / 历史昵称 / 用户 ID<input id="author-q" value="${esc(authorView.q)}"></label>
    <label>IP 属地<input id="author-region" value="${esc(authorView.region)}"></label>
    <label>IP 来源<select id="author-source">${options(['作品','主页','评论区'],authorView.source)}</select></label>
    <label>属地数据状态<select id="author-data-status">${options(['已采集','未采集','采集不到','采集失败','未公开'],authorView.dataStatus)}</select></label>
    <label>主页核验状态<select id="author-status">${options(['未采集','采集失败','未公开','已采集','需验证','已暂停','排队中','采集中'],authorView.status)}</select></label>
    <label>角色<select id="author-role">${options(['发帖人','评论人'],authorView.role)}</select></label>
    ${button('筛选','authors-filter')}${button('导出当前结果','authors-export')}</div>
    <p class="tiny">${rows.length} / ${state.authors?.length || 0} 位本地用户。汇总本地作品、评论区与主页，显示最近有可靠观察时间的有效属地；无时间的记录明确标为历史记录。打开页面不采集平台数据。</p></section>
    <section class="panel stack"><div class="card-flow author-card-flow">${visible.map(a => {
      const ip=locations.get(a.id);
      const published=state.notes.filter(n=>n.author_id===a.id).length;
      const participated=new Set(state.comments.filter(c=>c.user_id===a.id).map(c=>c.note_id)).size;
      return `<article class="flow-card author-card">
        <header class="flow-heading"><strong>${esc(a.name||'昵称待核验')}</strong><small class="tiny flow-id">${esc(a.id)}</small></header>
        <div class="flow-tags">${(a.roles||[]).map(r=>`<span class="badge">${esc(r)}</span>`).join(' ')||'—'}</div>
        <dl class="flow-meta">
          <div><dt>IP 属地</dt><dd>${esc(ip.region||'—')}</dd></div>
          <div><dt>IP 来源</dt><dd>${esc(ip.source||'—')}</dd></div>
          <div><dt>属地数据状态</dt><dd>${esc(ip.status)}</dd></div>
          <div><dt>主页核验</dt><dd>${esc(authorRegionStatus(a))}</dd></div>
        </dl>
        <p class="tiny">发布 ${published} 篇 · 参与 ${participated} 篇 · ${new Set(a.comment_ids||[]).size} 条评论</p>
        <p class="tiny">属地记录时间 ${esc(readableTime(ip.at||(ip.region?'历史记录，时间未知':'—')))}</p>
        <div class="flow-actions">${button('查看详情','authors-detail',a.id)}</div>
      </article>`;
    }).join('')||'<p class="flow-empty">暂无匹配用户</p>'}</div>
    <div class="row">${authorView.page > 0 ? button('上一页','authors-prev') : ''}
    <span class="tiny">第 ${authorView.page+1} / ${lastPage+1} 页</span>${authorView.page < lastPage ? button('下一页','authors-next') : ''}</div>
    </section></div>`;
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  const action = b?.dataset.action;
  if (!action?.startsWith('authors-')) return;
  e.stopImmediatePropagation();
  if (action === 'authors-detail') {
    authorView.scroll = window.scrollY;
    authorView.selectedId = b.dataset.id;
  }
  if (action === 'authors-back') authorView.selectedId = '';
  if (action === 'authors-next') authorView.page++;
  if (action === 'authors-prev') authorView.page--;
  if (action === 'authors-filter') {
    Object.assign(authorView,{q:$('#author-q').value.trim(),region:$('#author-region').value.trim(),
      source:$('#author-source').value,status:$('#author-status').value,role:$('#author-role').value,dataStatus:$('#author-data-status').value,page:0});
  }
  if (action === 'authors-export') {
    const locations = authorIpLocations();
    const rows = [['用户ID','昵称','历史昵称','角色','IP属地','IP来源','属地数据状态','主页核验状态','属地记录时间','简介'],
      ...authorRows(locations).map(a => [a.id,a.name,(a.aliases || []).join('、'),(a.roles || []).join(' / '),locations.get(a.id).region || '',locations.get(a.id).source || '',locations.get(a.id).status,authorRegionStatus(a),locations.get(a.id).at || '',a.bio || ''])];
    const csv = '\ufeff' + rows.map(row => row.map(v => '"' + String(/^[=+@-]/.test(String(v)) ? "'" + v : v).replaceAll('"','""') + '"').join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = '作者库.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
    return;
  }
  render();
  if (action === 'authors-detail') window.scrollTo(0, 0);
  if (action === 'authors-back') window.scrollTo(0, authorView.scroll);
},true);

const beforeAuthorRender = render;
render = function () {
  beforeAuthorRender();
  const badge = document.querySelector('.aside-foot strong');
  if (badge) badge.textContent = state.account?.name || '未同步账号';
};
if (state) render();
