/* Local FSEvents feed. No media reads and no history or path logs. */
#include <CoreServices/CoreServices.h>
#include <dispatch/dispatch.h>
#include <errno.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <sys/event.h>
#include <sys/stat.h>
#include <unistd.h>

static pid_t owner;

/* A closed pipe must also end an idle watch. Keep this check independent
   of the event queue in case the reader exits while a write is blocked. */
static void *monitor_owner(void *unused) {
    (void)unused;
    struct stat st;
    struct kevent event;
    int kq = -1;
    if (!fstat(STDOUT_FILENO, &st) && S_ISFIFO(st.st_mode)) {
        kq = kqueue();
        EV_SET(&event, STDOUT_FILENO, EVFILT_WRITE, EV_ADD | EV_CLEAR, 0, 0, NULL);
        if (kq < 0 || kevent(kq, &event, 1, NULL, 0, NULL) < 0) _exit(3);
    }
    const struct timespec timeout = { .tv_sec = 1 };
    while (getppid() == owner) {
        if (kq < 0) {
            sleep(1);
            continue;
        }
        int n = kevent(kq, NULL, 0, &event, 1, &timeout);
        if (n > 0 && event.flags & (EV_EOF | EV_ERROR)) break;
        if (n < 0 && errno != EINTR) break;
    }
    _exit(0);
}

static void changes(ConstFSEventStreamRef stream, void *info, size_t count,
                    void *paths, const FSEventStreamEventFlags flags[],
                    const FSEventStreamEventId ids[]) {
    (void)stream;
    (void)info;
    (void)ids;
    char **names = paths;
    for (size_t i = 0; i < count; i++) {
        /* NUL framing preserves tabs and newlines in filenames. */
        if (fprintf(stdout, "%x\t%s%c", (unsigned)flags[i], names[i], 0) < 0 ||
            fflush(stdout) == EOF) _exit(0);
    }
}

int main(int argc, char **argv) {
    owner = getppid();
    if (argc < 2 || owner == 1) return 2;
    signal(SIGPIPE, SIG_IGN);
    pthread_t watchdog;
    if (pthread_create(&watchdog, NULL, monitor_owner, NULL)) return 3;
    pthread_detach(watchdog);
    CFMutableArrayRef roots = CFArrayCreateMutable(NULL, 0, &kCFTypeArrayCallBacks);
    if (!roots) return 3;
    for (int i = 1; i < argc; i++) {
        if (argv[i][0] != '/') return 2;
        CFStringRef root = CFStringCreateWithFileSystemRepresentation(NULL, argv[i]);
        if (!root) return 2;
        CFArrayAppendValue(roots, root);
        CFRelease(root);
    }
    FSEventStreamRef stream = FSEventStreamCreate(
        NULL, changes, NULL, roots, kFSEventStreamEventIdSinceNow, 0.4,
        kFSEventStreamCreateFlagFileEvents | kFSEventStreamCreateFlagWatchRoot |
        kFSEventStreamCreateFlagNoDefer);
    CFRelease(roots);
    if (!stream) return 4;
    /* Start the main queue only after completing the handshake. */
    FSEventStreamSetDispatchQueue(stream, dispatch_get_main_queue());
    if (!FSEventStreamStart(stream)) {
        FSEventStreamInvalidate(stream);
        FSEventStreamRelease(stream);
        return 5;
    }
    if (fwrite("READY", 1, 6, stdout) != 6 || fflush(stdout) == EOF) return 6;
    dispatch_main();
}
