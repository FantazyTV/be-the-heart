// The clock of a class room without a server. Browsers slow down the timers of a hidden tab, but not in here.
setInterval(() => postMessage(0), 50);
