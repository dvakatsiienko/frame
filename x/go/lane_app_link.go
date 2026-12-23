package main

import (
	"net"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"
)

// an app a lane's member serves: the glide card links it while this pid still listens on the address's port, so another
// app that takes the port never wears the lane's link
type laneApp struct {
	Name string `json:"name"`
	URL  string `json:"url"`
	Port int    `json:"port"`
	Pid  int    `json:"pid"`
}

// x lane app-link <name> <url> (FRM-784): the caller's own thread record takes the app, and the pid that listens on its
// port at the call
func laneAppLink(r *Run, args []string, _ Flags) (any, error) {
	usage := "x lane app-link <name> <url>"
	name, address := strings.TrimSpace(args[0]), args[1]
	if name == "" {
		return nil, usageFail("the app has no name", usage)
	}
	port, ok := localPort(address)
	if !ok {
		return nil, usageFail(quote(address)+" is no page of this mac, like http://localhost:5180", usage)
	}
	pid, err := listenerOf(port)
	if err != nil {
		return nil, err
	}
	app := laneApp{Name: name, URL: address, Port: port, Pid: pid}
	lane, err := writeLaneApp(app)
	if err != nil {
		return nil, err
	}
	r.Done(name+" stands on the card of "+lane, "")
	return ordered{{"lane", lane}, {"app", app}}, nil
}

// the port of an http address on this mac; any other address is refused, since only a local listener has a pid to hold
func localPort(address string) (int, bool) {
	u, err := url.Parse(address)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return 0, false
	}
	host := strings.ToLower(u.Hostname())
	ip := net.ParseIP(host)
	if host != "localhost" && !strings.HasSuffix(host, ".localhost") && (ip == nil || !ip.IsLoopback()) {
		return 0, false
	}
	if u.Port() == "" {
		return map[string]int{"http": 80, "https": 443}[u.Scheme], true
	}
	port, err := strconv.Atoi(u.Port())
	return port, err == nil && port > 0 && port < 65536
}

func listenerOf(port int) (int, error) {
	next := "lsof -nP -iTCP:" + strconv.Itoa(port) + " -sTCP:LISTEN"
	// lsof exits 1 when nothing listens, its stdout empty
	found, _ := run("", nil, "", "lsof", "-nP", "-iTCP:"+strconv.Itoa(port), "-sTCP:LISTEN", "-t")
	pids := strings.Fields(found.out)
	slices.Sort(pids)
	pids = slices.Compact(pids)
	if len(pids) == 0 {
		return 0, &Fail{Refused: true, Msg: "nothing listens on port " + strconv.Itoa(port) + " yet: start the app, then link it", Next: next}
	}
	if len(pids) > 1 {
		return 0, &Fail{Refused: true, Msg: "port " + strconv.Itoa(port) + " has " + strconv.Itoa(len(pids)) + " listeners, so the link could open another app: give yours a port of its own", Next: next}
	}
	return strconv.Atoi(pids[0])
}

func writeLaneApp(app laneApp) (lane string, err error) {
	table, err := readProcessTable()
	if err != nil {
		return "", err
	}
	chain := callerChain(table, powerSessionsDir())
	path := threadStorePath()
	if len(chain) == 0 || path == "" {
		return "", &Fail{Refused: true, Msg: "no thread runs this call, so no lane's card could take the link", Next: "x thread list"}
	}
	unlock, err := lockThreadStore(path)
	if err != nil {
		return "", err
	}
	defer unlock()
	sid := callerThread(chain[0], false).SessionID
	store, err := readThreadStore(path)
	if err != nil {
		return "", err
	}
	i := slices.IndexFunc(store.Threads, func(t thread) bool { return sid != "" && t.SessionID == sid && t.Lane != "" })
	if i < 0 {
		return "", &Fail{Refused: true, Msg: "this thread is in no lane, so no card could take the link", Next: "x thread list"}
	}
	store.Threads[i].App = &app
	return store.Threads[i].Lane, writeThreadStore(path, time.Now(), store.Threads)
}
