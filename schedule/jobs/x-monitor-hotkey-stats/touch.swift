import Foundation

// When dima last touched this Mac, for AFK's readers: herdr's clock and dark screens, x-mod-stash, x-mod-guard. The file holds two
// times and nothing of what was pressed or where:
//   touchedAt — his last touch, ms since 1970
//   hearsAt   — the last moment this job was known to hear him. It stands still while the job is down or deaf, so a reader takes an
//               old one as «not hearing», never as «he is away»
struct Touch: Codable, Equatable {
    var touchedAt: Int64
    var hearsAt: Int64
}

// what the tap got since it began, each on the clock its reader needs: `at` of anyone's newest event on the one that stops in sleep,
// `hisAt` of his own on the one that goes on
struct Heard {
    var at: Int64 = 0
    var hisAt: Int64 = 0
}

// one look: `now` runs on through sleep, `awake` stops in it, and neither moves when the Mac's date is set. `macAgo`: how long ago the
// Mac itself counted its newest event of the kinds the tap asks for
struct Look {
    var now: Int64
    var awake: Int64
    var macAgo: Int64
    var isTapOn = true
    var areKeysHidden = false
}

struct TouchBook {
    private(set) var touch: Touch
    private var heardAt: Int64
    private var missedAt: Int64 = 0
    private var misses = 0
    private var wasHearing = true

    // the Mac's own count sees an event a moment before the tap does
    static let slack: Int64 = 1_000
    // an event the tap never got is another app's: a hotkey it took for itself, by his hand or an agent's, so it is no touch. this many
    // in a row, none heard between, is a deaf tap
    static let deafAfter = 3

    // a job that starts again keeps the last touch it wrote; what came while nobody listened may have been his
    init(kept: Touch?, first: Look) {
        let macAt = first.now - first.macAgo
        let old = kept.map { macAt > $0.hearsAt + Self.slack ? max($0.touchedAt, macAt) : $0.touchedAt }
        touch = Touch(touchedAt: min(first.now, old ?? first.now), hearsAt: first.now)
        heardAt = first.awake
    }

    mutating func look(_ l: Look, heard: Heard) {
        touch.touchedAt = max(touch.touchedAt, heard.hisAt)
        if heard.at > heardAt {
            heardAt = heard.at
            misses = 0
        }
        let macAwakeAt = l.awake - l.macAgo
        if macAwakeAt > max(heardAt, missedAt) + Self.slack {
            missedAt = macAwakeAt
            misses += 1
        }
        let isHearing = l.isTapOn && !l.areKeysHidden && misses < Self.deafAfter
        if isHearing {
            // what the Mac counted while the job was deaf may have been his: a touch too many keeps his screens lit
            if !wasHearing { touch.touchedAt = max(touch.touchedAt, l.now - l.macAgo) }
            touch.hearsAt = l.now
        }
        wasHearing = isHearing
    }
}
