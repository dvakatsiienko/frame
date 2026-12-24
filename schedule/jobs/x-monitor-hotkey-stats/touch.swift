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

// what the tap got since it began: `at` of anyone's newest event, `hisAt` of his own, ms since 1970
struct Heard {
    var at: Int64 = 0
    var hisAt: Int64 = 0
}

struct TouchBook {
    private(set) var touch: Touch
    private var heardAt: Int64
    private var missedAt: Int64 = 0
    private var misses = 0

    // the Mac's own count sees an event a moment before the tap does
    static let slack: Int64 = 1_000
    // one missed event is another app's: a hotkey it took for itself. this many in a row, none heard between, is a deaf tap
    static let deafAfter = 3

    // a job that starts again keeps the last touch it wrote; what came while nobody listened may have been his
    init(kept: Touch?, now: Int64, macLastAt: Int64) {
        let old = kept.map { macLastAt > $0.hearsAt + Self.slack ? max($0.touchedAt, macLastAt) : $0.touchedAt }
        touch = Touch(touchedAt: min(now, old ?? now), hearsAt: now)
        heardAt = now
    }

    // `macLastAt`: the Mac's own time of the newest event of the kinds the tap asks for. one the tap never got counts as his, since
    // nobody knows whose it was: a touch too many keeps his screens lit, one too few leaves him in the dark
    mutating func look(now: Int64, heard: Heard, macLastAt: Int64, isTapOn: Bool, areKeysHidden: Bool) {
        touch.touchedAt = max(touch.touchedAt, heard.hisAt)
        if heard.at > heardAt {
            heardAt = heard.at
            misses = 0
        }
        if macLastAt > max(heardAt, missedAt) + Self.slack {
            missedAt = macLastAt
            misses += 1
            touch.touchedAt = max(touch.touchedAt, macLastAt)
        }
        if isTapOn && !areKeysHidden && misses < Self.deafAfter { touch.hearsAt = now }
    }
}
