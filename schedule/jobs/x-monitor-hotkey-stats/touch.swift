import Foundation

// When dima last touched this Mac, for AFK's readers: herdr's clock and dark screens, x-mod-stash, x-mod-guard. The file holds two
// times and nothing of what was pressed or where:
//   touchedAt — his last touch, ms since 1970
//   hearsAt   — the last moment this job was known to hear him. It stands still while the job is down or deaf, so a reader takes an
//               old one as «not hearing», never as «he is away»
struct Touch: Codable, Equatable {
    var touchedAt: Int64
    var hearsAt: Int64

    // a kept file whose times no job of ours wrote is no file
    func isPlausible(at date: Int64) -> Bool {
        let dates = 0...(date + 86_400_000)
        return dates.contains(touchedAt) && dates.contains(hearsAt)
    }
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
    private var wereKeysHidden = false
    // when the newest event nobody heard came, on the clock that runs on; 0 while the job hears
    private var owedAt: Int64 = 0

    // the Mac's own count sees an event a moment before the tap does
    static let slack: Int64 = 1_000
    // an event the tap never got is another app's: a hotkey it took for itself, by his hand or an agent's, so it is no touch. this many
    // in a row, none heard between, is a deaf tap
    static let deafAfter = 3
    // hotkeys another app took, and then he left, look the same: with nothing more missed for this long it hears again, and the next
    // miss alone makes it deaf
    static let quiet: Int64 = 60_000

    // a job that starts again keeps the last touch it wrote; what came while nobody listened may have been his. a sleep between that
    // event and the start is not known here, so it may read later than it was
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
            // a password field or the lock hides each key from the tap: one nobody heard then is most likely his, and the tap no deafer.
            // the last one may read as shown already, its field gone with it
            if l.areKeysHidden || wereKeysHidden {
                touch.touchedAt = max(touch.touchedAt, l.now - l.macAgo)
            } else {
                misses += 1
                owedAt = l.now - l.macAgo
            }
        }
        wereKeysHidden = l.areKeysHidden
        if misses >= Self.deafAfter, l.now - owedAt >= Self.quiet { misses = Self.deafAfter - 1 }
        let isHearing = l.isTapOn && misses < Self.deafAfter
        if isHearing {
            // what the job never got while deaf may have been his: a touch too many keeps his screens lit. one it got is judged already
            if !wasHearing { touch.touchedAt = max(touch.touchedAt, owedAt) }
            owedAt = 0
            touch.hearsAt = l.now
        }
        wasHearing = isHearing
    }
}

// a touch keeps the date it was first written with, since herdr keeps the date AFK began beside it: a clock set forward would else carry
// an old touch past it. a date still to come, the clock set back, is written anew
struct TouchDate {
    private var at: Int64?
    private var date: Int64 = 0

    mutating func dated(_ touch: Touch, ahead: Int64, now: Int64) -> Touch {
        if at != touch.touchedAt || date > now + ahead {
            at = touch.touchedAt
            date = touch.touchedAt + ahead
        }
        return Touch(touchedAt: date, hearsAt: touch.hearsAt + ahead)
    }
}
