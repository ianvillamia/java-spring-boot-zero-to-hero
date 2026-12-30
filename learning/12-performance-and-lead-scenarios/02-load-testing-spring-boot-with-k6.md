# 12.2 Hands-on load testing Spring Boot with k6

> Builds on: [12.1 What performance testing is and why Spring Boot needs it](01-what-is-performance-testing.md). You timed the notebook page with an `xargs` loop and found its p95 too slow. This lesson replaces the loop with test scripts you keep in Git, run again and again, and that fail on their own when the target is missed.

### Prerequisite check: k6

**k6** is a free, open-source load testing tool from Grafana Labs. You write each test as a small JavaScript file, and k6 runs it with many simulated users at once. It's a single program: no Node.js or browser needed. Install it:

```bash
brew install k6                      # macOS
winget install k6 --source winget    # Windows
k6 version
```

```
k6 v2.4.0 (commit/devel, go1.27.4, darwin/arm64)
```

On Linux, follow the install page at grafana.com/docs/k6. Your version may be newer; every output in this lesson comes from k6 v2.4.0. Keep the Notes app from 12.1 running, with its million notes.

## 1. What it is

Here's a complete k6 test. Save it as `perf/smoke.js` in your project:

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  duration: '30s',
};

export default function () {
  const res = http.get('http://localhost:8080/notebooks/7/notes');
  check(res, { 'status is 200': (r) => r.status === 200 });
  sleep(1);
}
```

Run it with `k6 run smoke.js` from the `perf` folder. Thirty seconds later, k6 prints a summary. Its most important line:

```
    http_req_duration..............: avg=47.42ms min=27.14ms med=50.02ms max=52.53ms p(90)=51.86ms p(95)=52.2ms
```

A **load testing tool** plays many users at once and measures every request. k6 calls each simulated user a **virtual user (VU)**. A VU runs your `default function` again and again until the test ends, and k6 turns every request it makes into the percentiles from lesson 12.1.

## 2. Why it matters

The `xargs` loop from 12.1 fired requests as fast as it could and left the maths to you. A k6 script is better in four ways:

- **Repeatable.** The script lives in Git next to the code, so every run tests exactly the same thing.
- **Realistic.** Users ramp up and down, pause between clicks, and open different notebooks.
- **Pass or fail.** A target like "p95 under 200 ms" becomes part of the script. k6 exits with an error code when it's missed, so a build can stop a slow release.
- **One report.** Percentiles, error rate and requests per second come out together, every time.

## 3. How it works

### 3.1 Your first script, line by line

| Line | What it does |
|---|---|
| `import http from 'k6/http'` | k6's HTTP client: `http.get`, `http.post` |
| `import { check, sleep } from 'k6'` | Two helpers: test an answer, and pause |
| `vus: 1` | Run one virtual user |
| `duration: '30s'` | Keep it running for 30 seconds |
| `export default function` | What one VU does in one loop, called an **iteration** |
| `check(res, { 'status is 200': (r) => r.status === 200 })` | Records whether the answer was right; a failed check never stops the test |
| `sleep(1)` | Wait one second, like a person reading the page. This is called **think time** |

One VU, 30 seconds, one request per second: this is the **smoke test** from 12.1. It proves the page works before you put any real load on it.

### 3.2 Read the output line by line

k6 first says what it's about to do:

```
     execution: local
        script: smoke.js
        output: -

     scenarios: (100.00%) 1 scenario, 1 max VUs, 1m0s max duration (incl. graceful stop):
              * default: 1 looping VUs for 30s (gracefulStop: 30s)
```

`output: -` means results only go to your screen. `gracefulStop: 30s` gives a request still running at the end 30 more seconds to finish. Then come the results:

```
  █ TOTAL RESULTS

    checks_total.......: 29      0.953304/s
    checks_succeeded...: 100.00% 29 out of 29
    checks_failed......: 0.00%   0 out of 29

    ✓ status is 200

    HTTP
    http_req_duration..............: avg=47.42ms min=27.14ms med=50.02ms max=52.53ms p(90)=51.86ms p(95)=52.2ms
      { expected_response:true }...: avg=47.42ms min=27.14ms med=50.02ms max=52.53ms p(90)=51.86ms p(95)=52.2ms
    http_req_failed................: 0.00%  0 out of 29
    http_reqs......................: 29     0.953304/s
```

```
    EXECUTION
    iteration_duration.............: avg=1.04s   min=1.02s   med=1.05s   max=1.05s   p(90)=1.05s   p(95)=1.05s
    iterations.....................: 29     0.953304/s
    vus............................: 1      min=1       max=1
    vus_max........................: 1      min=1       max=1

    NETWORK
    data_received..................: 68 kB  2.2 kB/s
    data_sent......................: 2.6 kB 84 B/s

running (0m30.4s), 0/1 VUs, 29 complete and 0 interrupted iterations
default ✓ [ 100% ] 1 VUs  30s
```

| Metric | What it means |
|---|---|
| `checks_succeeded` | The share of your `check` conditions that passed: here all 29 |
| `http_req_duration` | Latency of every request: average, min, median (`med`, the p50), max, `p(90)` and `p(95)` |
| `{ expected_response:true }` | The same timings, counting only successful answers |
| `http_req_failed` | The share of requests that failed: a status of 400 or higher, or no answer at all |
| `http_reqs` | How many requests were sent, then the throughput: 0.95 per second |
| `iteration_duration` | How long one loop of your function took, including `sleep(1)` |
| `iterations` | How many loops all the VUs finished |
| `vus` | VUs running at the end, with the lowest and highest count during the test |
| `vus_max` | VUs k6 prepared for the test |
| `data_received` | Bytes the app sent back, in total and per second |

One trap: the `✓` after `default` on the last line only means the run finished. It says nothing about whether the app was fast enough.

### 3.3 Break it: a load test with no pass/fail line

Now the **load test** from 12.1's plan: ramp up to 100 users, hold, ramp down. Save it as `perf/load.js`:

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = {
  stages: [
    { duration: '30s', target: 100 }, // ramp up from 0 to 100 VUs
    { duration: '1m', target: 100 },  // hold 100 VUs for a minute
    { duration: '30s', target: 0 },   // ramp back down
  ],
};

export default function () {
  const res = http.get(`http://localhost:8080/notebooks/${Math.ceil(Math.random() * 1000)}/notes`);
  check(res, { 'status is 200': (r) => r.status === 200 });
  sleep(1);
}
```

`stages` changes the number of VUs over time, and k6 moves smoothly from one `target` to the next. `Math.ceil(Math.random() * 1000)` picks a notebook from 1 to 1000, so each request asks for different data, like real users.

Every one of those requests takes the path from 12.1: `NotebookController` hands it to `NoteService.newestInNotebook`, which runs the derived query on `NoteRepository` inside a read-only transaction. A slow step anywhere on that path shows up in k6's numbers.

Run it, then print its **exit code**, the number every command leaves behind (0 means success):

```bash
k6 run load.js
echo $?
```

```
    http_req_duration..............: avg=417.98ms min=19.85ms med=343.21ms max=3.21s p(90)=876.77ms p(95)=1s
    http_req_failed................: 0.00%  0 out of 6394
    http_reqs......................: 6394   53.102398/s

running (2m00.4s), 000/100 VUs, 6394 complete and 0 interrupted iterations
default ✓ [ 100% ] 000/100 VUs  2m0s
0
```

One person in 20 waited a second or more, and someone waited 3.2 seconds. Yet there isn't a single `✗`, and the exit code is `0`. A build server running this test would happily ship the slow page.

### 3.4 Fix it: thresholds turn the target into pass or fail

A **threshold** is a pass/fail rule on a metric. Add 12.1's target to the same script, as one new `thresholds` entry next to `stages`:

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = {
  stages: [{ duration: '30s', target: 100 }, { duration: '1m', target: 100 }, { duration: '30s', target: 0 }],
  thresholds: {
    http_req_duration: ['p(95)<200'], // 95% of requests faster than 200 ms
    http_req_failed: ['rate<0.01'],   // fewer than 1% of requests fail
  },
};

export default function () {
  const res = http.get(`http://localhost:8080/notebooks/${Math.ceil(Math.random() * 1000)}/notes`);
  check(res, { 'status is 200': (r) => r.status === 200 });
  sleep(1);
}
```

The `stages` are the same three steps as before, written on one line. Run it again:

```bash
k6 run load.js
echo $?
```

```
  █ THRESHOLDS

    http_req_duration
    ✗ 'p(95)<200' p(95)=353.57ms

    http_req_failed
    ✓ 'rate<0.01' rate=0.00%

    http_req_duration..............: avg=180.05ms min=20.29ms med=193.24ms max=729.1ms p(90)=313.4ms p(95)=353.57ms
time="2026-12-22T14:20:24+08:00" level=error msg="thresholds on metrics 'http_req_duration' have been crossed"
99
```

- **`✗ 'p(95)<200'`:** the latency rule failed, and k6 shows the real value next to it: 353.57 ms.
- **`✓ 'rate<0.01'`:** no request failed, so the error rule passed.
- **Exit code `99`:** k6's code for "a threshold was crossed". Anything other than `0` fails a build.

Look at the average: 180 ms, under the 200 ms line. A target written on the average would have passed. Averages lie, again. This run was also faster than the one in 3.3. Load test numbers move a little between runs, so compare a few runs, not one.

Add the same `thresholds` to `smoke.js` too. One user still passes it easily, which tells you the problem only appears under load:

```
    http_req_duration
    ✓ 'p(95)<200' p(95)=64.36ms
```

### 3.5 A spike test: a sudden rush

A **spike test** jumps from a few users to many in seconds, like everyone opening the app after a reminder email. Save `perf/spike.js`:

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = {
  stages: [{ duration: '10s', target: 10 }, { duration: '10s', target: 200 },  // a jump to 200 VUs
           { duration: '30s', target: 200 }, { duration: '10s', target: 0 }],
  thresholds: { http_req_duration: ['p(95)<200'], http_req_failed: ['rate<0.01'] },
};

export default function () {
  const res = http.get(`http://localhost:8080/notebooks/${Math.ceil(Math.random() * 1000)}/notes`);
  check(res, { 'status is 200': (r) => r.status === 200 });
  sleep(1);
}
```

```bash
k6 run spike.js
```

```
    http_req_duration
    ✗ 'p(95)<200' p(95)=1.64s

    http_req_duration..............: avg=1.2s min=19.94ms med=1.45s max=3.13s p(90)=1.6s p(95)=1.64s
    http_req_failed................: 0.00%  0 out of 3753
    http_reqs......................: 3753   61.775402/s
    vus_max........................: 200    min=200       max=200
```

Compare `http_reqs` with the load test: about 64 requests per second with 100 users, and about 62 with 200. Twice the users, no extra throughput, and p95 jumps to 1.64 s. That's 12.1's warning sign: something has run out, and requests are waiting in line.

### 3.6 Which option for which test

| Option | What it does |
|---|---|
| `vus` and `duration` | A fixed number of VUs for a fixed time: smoke tests |
| `stages` | Ramps VUs up and down over time: load, stress, spike and soak tests |
| `thresholds` | Pass/fail rules on any metric; a crossed rule makes k6 exit with code 99 |
| `check` | Tests one answer and counts the result; never stops the test |
| `sleep` | Think time between one user's actions |
| `tags` | Labels requests, so one endpoint can get its own threshold (section 4) |

## 4. Notes app example

Real traffic mixes reading and writing. This test has each VU read one note, then create one, and holds only the reads to the 200 ms target. Both calls go through `NoteController`, `NoteService` and `NoteRepository`, so one script loads the whole stack, reads and writes. Save it as `perf/mixed.js`:

```javascript
import http from 'k6/http';
import { check, sleep } from 'k6';
export const options = {
  vus: 20, duration: '1m',
  thresholds: { 'http_req_duration{name:read}': ['p(95)<200'], http_req_failed: ['rate<0.01'] },
};

export default function () {
  const read = http.get('http://localhost:8080/notes/1', { tags: { name: 'read' } });
  const body = JSON.stringify({ title: `Load test ${__VU}-${__ITER}`, content: 'k6', notebookId: 1 });
  const params = { headers: { 'Content-Type': 'application/json' }, tags: { name: 'write' } };
  check(read, { 'read is 200': (r) => r.status === 200 });
  check(http.post('http://localhost:8080/notes', body, params), { 'write is 201': (r) => r.status === 201 });
  sleep(1);
}
```

- **`http.post(url, body, params)`** sends a body, like `curl -X POST -d` did in lesson 5.4. `params` holds the headers.
- **`tags: { name: 'read' }`** labels a request. `http_req_duration{name:read}` is the same metric, counting only requests with that label.
- **`__VU`** is the number of the current VU, from 1. **`__ITER`** counts that VU's loops, from 0. Together they give every new note its own title.

```
    http_req_duration{name:read}
    ✓ 'p(95)<200' p(95)=17.99ms

    ✓ read is 200
    ✓ write is 201

      { name:read }................: avg=8.93ms min=1.95ms med=7.42ms max=53.2ms p(90)=13.95ms p(95)=17.99ms
    http_req_failed................: 0.00%  0 out of 2360
```

Keep all four scripts in a `perf` folder next to `src`. Run the smoke test on every build, and the load and spike tests before each release.

## 5. Common beginner mistakes

- **No thresholds.** Without them every run ends `✓`, however slow it was. Write the target into the script.
- **No `sleep`.** Each VU then fires requests nonstop, so 100 VUs act like thousands of people. Add think time.
- **Not checking answers.** A fast `500` error looks great in `http_req_duration`. Use `check` and a `http_req_failed` threshold.
- **The same URL every time.** One notebook stays in the database's memory and looks fast. Spread requests over realistic ids.
- **Running k6, the app and the database on one laptop.** They fight over the same CPU. Fine for learning; for real numbers, run k6 from another machine.
- **Trusting a single run.** Numbers move between runs. Repeat a test before you believe a change.

## 6. Interview corner

### Q1. What is a virtual user in k6, and how does it relate to requests per second?
- **What it is:** A VU is one simulated user running the `default function` in a loop. RPS depends on how many VUs run, how long each request takes, and the think time.
- **The goal:** Model people, not raw request rates.
- **Notes app example:** 100 VUs with `sleep(1)` made about 64 requests per second against the notebook page.

### Q2. What is a k6 threshold?
- **What it is:** A pass/fail rule on a metric, like `http_req_duration: ['p(95)<200']`. If it's crossed, k6 marks it `✗` and exits with code 99.
- **The goal:** Let a build stop a slow release on its own.
- **Notes app example:** The load test failed with `p(95)=353.57ms`, even though the average was only 180 ms.

### Q3. How do smoke, load and spike tests differ in a k6 script?
- **What it is:** Mostly the `options`: `vus` and `duration` for smoke, `stages` that ramp up and hold for load, and `stages` that jump suddenly for spike.
- **The goal:** Keep the user's actions the same and change only the traffic shape.
- **Notes app example:** `smoke.js` runs 1 VU for 30 s, `load.js` ramps to 100, and `spike.js` jumps from 10 to 200 in 10 s.

### Q4. Why look at `http_req_failed` as well as `http_req_duration`?
- **What it is:** `http_req_failed` is the share of requests with a status of 400 or more, or no answer at all.
- **The goal:** Fast errors aren't success. Both numbers need a threshold.
- **Notes app example:** Every Notes test keeps `http_req_failed: ['rate<0.01']` next to its latency rule.

## 7. Quick recap

- k6 runs a JavaScript test with many virtual users; each VU loops over the `default function`.
- `vus`, `duration` and `stages` shape the traffic; `check` and `sleep` make users realistic.
- Read `http_req_duration` for latency percentiles, `http_req_failed` for errors and `http_reqs` for throughput.
- Without thresholds every run passes. `p(95)<200` makes k6 exit with 99 when the target is missed.
- On the notebook page, 1 user passes, 100 users fail, and 200 users add no throughput: something runs out.

## 8. Next up

k6 tells you the page is too slow, not why. [12.3 Finding the bottleneck: observability, EXPLAIN ANALYZE and thread dumps](03-finding-the-bottleneck.md) follows the slow requests into the app, the connection pool, the threads and the database, finds the cause, and fixes it.
