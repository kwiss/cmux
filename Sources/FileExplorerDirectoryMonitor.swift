import Foundation

/// Watches a directory tree using FSEvents and delivers debounced change notifications.
final class FileExplorerDirectoryMonitor {
    private var stream: FSEventStreamRef?
    private let queue = DispatchQueue(label: "com.cmux.file-explorer-monitor", qos: .utility)
    private var debounceWorkItem: DispatchWorkItem?
    private let debounceInterval: TimeInterval = 0.2 // 200ms

    /// Called on main queue when watched directory contents change.
    var onDirectoryChanged: ((String) -> Void)?

    /// The directory currently being monitored.
    private(set) var watchedPath: String?

    func startWatching(path: String) {
        stopWatching()
        watchedPath = path

        var context = FSEventStreamContext()
        context.info = Unmanaged.passUnretained(self).toOpaque()

        let paths = [path] as CFArray
        let flags: FSEventStreamCreateFlags =
            UInt32(kFSEventStreamCreateFlagUseCFTypes) |
            UInt32(kFSEventStreamCreateFlagFileEvents) |
            UInt32(kFSEventStreamCreateFlagNoDefer)

        guard let stream = FSEventStreamCreate(
            nil,
            { (_, info, numEvents, eventPaths, _, _) in
                guard let info else { return }
                let monitor = Unmanaged<FileExplorerDirectoryMonitor>.fromOpaque(info).takeUnretainedValue()
                guard let paths = unsafeBitCast(eventPaths, to: NSArray.self) as? [String],
                      let changedPath = paths.first else { return }
                monitor.handleFSEvent(changedPath: changedPath)
            },
            &context,
            paths,
            FSEventStreamEventId(kFSEventStreamEventIdSinceNow),
            0.3, // latency
            flags
        ) else { return }

        self.stream = stream
        FSEventStreamSetDispatchQueue(stream, queue)
        FSEventStreamStart(stream)
    }

    func stopWatching() {
        debounceWorkItem?.cancel()
        debounceWorkItem = nil

        if let stream {
            FSEventStreamStop(stream)
            FSEventStreamInvalidate(stream)
            FSEventStreamRelease(stream)
        }
        stream = nil
        watchedPath = nil
    }

    private func handleFSEvent(changedPath: String) {
        debounceWorkItem?.cancel()
        let workItem = DispatchWorkItem { [weak self] in
            guard let self, let watched = self.watchedPath else { return }
            DispatchQueue.main.async {
                self.onDirectoryChanged?(watched)
            }
        }
        debounceWorkItem = workItem
        queue.asyncAfter(deadline: .now() + debounceInterval, execute: workItem)
    }

    deinit {
        stopWatching()
    }
}
