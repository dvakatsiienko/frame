package main

import "time"

// what the --reserve flags ask: the times a session may take the record in, or the role's reservation dropped
type reservation struct {
	from, until time.Time
	isCancel    bool
}

// a signed start waits this long at most
const reserveMost = 8 * 24 * time.Hour

const (
	reserveUsage       = "x brief summon --apply --role <role> --reserve-from <2006-01-02T15:04:05Z07:00> --reserve-until <time> <the summon command>"
	reserveCancelUsage = "x brief summon --apply --role <role> --reserve-cancel"
)

// the --reserve flags, the zero reservation when none is typed. they name a start still to come, so they take a
// standing role and --apply, and no running --session
func reserveFlags(flags Flags, standing thread, now time.Time) (reservation, error) {
	isFrom, isUntil := flags[typedFlag+"reserve-from"] == true, flags[typedFlag+"reserve-until"] == true
	isCancel := flags["reserve-cancel"] == true
	if !isFrom && !isUntil && !isCancel {
		return reservation{}, nil
	}
	if standing.Role == "" || flags["apply"] != true || flagString(flags, "session") != "" {
		return reservation{}, usageFail("the --reserve flags sign a start still to come: they take --role and --apply, and no --session", reserveUsage)
	}
	if isCancel {
		if isFrom || isUntil {
			return reservation{}, usageFail("--reserve-cancel takes no time", reserveCancelUsage)
		}
		return reservation{isCancel: true}, nil
	}
	if !isFrom || !isUntil {
		return reservation{}, usageFail("a reservation names both --reserve-from and --reserve-until", reserveUsage)
	}
	var times [2]time.Time
	for i, name := range []string{"reserve-from", "reserve-until"} {
		at, err := time.Parse(time.RFC3339, flagString(flags, name))
		if err != nil {
			return reservation{}, usageFail("--"+name+" "+quote(flagString(flags, name))+" is no ISO time with its zone", reserveUsage)
		}
		times[i] = at
	}
	from, until := times[0], times[1]
	switch {
	case !until.After(now) || until.After(now.Add(reserveMost)):
		return reservation{}, usageFail("--reserve-until "+flagString(flags, "reserve-until")+" is not within the next 8 days", reserveUsage)
	case !from.Before(until):
		return reservation{}, usageFail("--reserve-from comes before --reserve-until", reserveUsage)
	}
	return reservation{from: from, until: until}, nil
}

// a plan with no summon command: --session records a running thread, --reserve-cancel drops a role's reservation
func commandlessPlan(r *Run, args []string, standing thread, reserve reservation, sid string) (any, error) {
	if !reserve.isCancel {
		if len(args) > 0 || standing.Role == "" {
			return nil, usageFail("--session records a running thread: --role and no command", "x brief summon --role <role> --session "+sid)
		}
		return recordRunningPlan(r, standing, sid)
	}
	if len(args) > 0 {
		return nil, usageFail("--reserve-cancel takes no summon command", reserveCancelUsage)
	}
	r.Open("summon")
	if err := standingGate("x brief summon --reserve-cancel", standing); err != nil {
		return nil, err
	}
	return summonPlanned{ordered: ordered{{"role", standingRoleWord(standing)}}, record: standing, reserve: reserve}, nil
}

func cancelReservationApply(r *Run, plan summonPlanned) (any, error) {
	isDropped, err := cancelReservation(plan.record, time.Now())
	if err != nil {
		return nil, &Fail{Msg: "the reservation was not dropped: " + err.Error(), Next: "x thread list"}
	}
	said := "ok: no reservation waits for "
	if isDropped {
		said = "ok: dropped the reservation for "
	}
	r.Done(said+standingRoleWord(plan.record), "")
	return append(ordered{{"cancelled", isDropped}}, plan.ordered...), nil
}
