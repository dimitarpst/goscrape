const { execSync } = require("child_process");

const PORTS = [3000];

function freePortWindows(port) {
    try {
        const output = execSync(`netstat -ano | findstr :${port} | findstr LISTENING`, {
            encoding: "utf8",
            stdio: ["pipe", "pipe", "ignore"]
        });

        const pids = new Set();
        for (const line of output.split(/\r?\n/)) {
            const match = line.trim().match(/(\d+)\s*$/);
            if (match) pids.add(match[1]);
        }

        for (const pid of pids) {
            if (pid === "0") continue;
            try {
                execSync(`taskkill /PID ${pid} /F`, { stdio: "ignore" });
                console.log(`Freed port ${port} (PID ${pid})`);
            } catch {
                // already gone
            }
        }
    } catch {
        // nothing listening
    }
}

function freePortUnix(port) {
    try {
        const output = execSync(`lsof -ti :${port}`, {
            encoding: "utf8",
            stdio: ["pipe", "pipe", "ignore"]
        });

        for (const pid of output.split(/\r?\n/).filter(Boolean)) {
            try {
                process.kill(Number(pid), "SIGTERM");
                console.log(`Freed port ${port} (PID ${pid})`);
            } catch {
                // already gone
            }
        }
    } catch {
        // nothing listening
    }
}

for (const port of PORTS) {
    if (process.platform === "win32") {
        freePortWindows(port);
    } else {
        freePortUnix(port);
    }
}
