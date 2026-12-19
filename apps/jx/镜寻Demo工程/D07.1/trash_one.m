// One verified file. Only macOS Trash is supported.
#import <Foundation/Foundation.h>
#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

static BOOL number(const char *s, uint64_t *out) {
    if (!*s || strspn(s, "0123456789") != strlen(s)) return NO;
    errno = 0;
    *out = strtoull(s, NULL, 10);
    return errno == 0;
}

static BOOL verified(const char *path, const uint64_t expected[4]) {
    char buf[PATH_MAX];
    if (!path || path[0] != '/' || strlcpy(buf, path, sizeof buf) >= sizeof buf)
        return NO;
    struct stat st;
    for (char *part = buf + 1; ; ) {
        char *end = strchr(part, '/');
        if (end) *end = 0;
        if (!*part || !strcmp(part, ".") || !strcmp(part, "..") ||
            lstat(buf, &st) != 0 || S_ISLNK(st.st_mode)) return NO;
        if (!end) break;
        if (!S_ISDIR(st.st_mode)) return NO;
        *end = '/';
        part = end + 1;
    }
    return S_ISREG(st.st_mode) && st.st_nlink == 1 &&
           (uint64_t)st.st_dev == expected[0] && st.st_ino == expected[1] &&
           (uint64_t)st.st_size == expected[2] &&
           (__int128)st.st_mtimespec.tv_sec * 1000000000 +
               st.st_mtimespec.tv_nsec == expected[3];
}

int main(int argc, char **argv) {
    @autoreleasepool {
        @try {
            if (argc != 6) return 2;
            uint64_t expected[4];
            for (int i = 0; i < 4; i++)
                if (!number(argv[i + 2], &expected[i])) return 2;
            if (!verified(argv[1], expected)) return 3;
            NSURL *source = [NSURL fileURLWithFileSystemRepresentation:argv[1]
                                                          isDirectory:NO relativeToURL:nil];
            NSURL *dest = nil;
            if (!source || !verified(source.fileSystemRepresentation, expected)) return 3;
            if (![NSFileManager.defaultManager trashItemAtURL:source
                                             resultingItemURL:&dest error:NULL]) return 4;
            if (!dest.isFileURL || !dest.path.length) return 5;
            NSData *json = [NSJSONSerialization dataWithJSONObject:
                @{@"ok": @YES, @"destination": dest.path} options:0 error:NULL];
            if (!json || fwrite(json.bytes, 1, json.length, stdout) != json.length ||
                fflush(stdout) != 0) return 5;
            return 0;
        } @catch (NSException *exception) {
            return 6;
        }
    }
}
