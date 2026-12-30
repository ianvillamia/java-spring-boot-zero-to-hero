# 12.1 What performance testing is and why Spring Boot needs it

> Builds on: [8.2 Performance: connection pools, thread pools, virtual threads](../08-senior/02-performance-pools-virtual-threads.md), [8.3 Concurrency and data consistency](../08-senior/03-concurrency-and-consistency.md) for PostgreSQL in Docker, and [8.7 Observability](../08-senior/07-observability.md) for percentiles. Part 12 puts the Notes app under real traffic, on purpose, before real users do it for you.

### Prerequisites check

Part 12 uses the Notes app from Part 5 (`Note`, `Notebook`, `NoteController`, `NoteService`, `NoteRepository`), running on the PostgreSQL container from lesson 8.3. Check your tools first:

```bash
java -version          # must say 21
docker --version
curl --version
```

```
openjdk version "21.0.13.1" 2026-11-17 LTS
Docker version 29.6.1, build 8900f1d
curl 8.7.1 (x86_64-apple-darwin26.0) libcurl/8.7.1 (SecureTransport) LibreSSL/3.3.6
```

Start the database from lesson 8.3 (or `docker start notes-db` if you still have it), and check that it answers:

```bash
docker run --name notes-db -d -p 5432:5432 \
  -e POSTGRES_DB=notes -e POSTGRES_USER=notes -e POSTGRES_PASSWORD=notes \
  postgres:18
docker exec notes-db pg_isready -U notes
```

```
/var/run/postgresql:5432 - accepting connections
```

Your `application.yml` needs these settings for Part 12. Keep everything else, including the `management` lines from lesson 8.2 that share `health` and `metrics`:

```yaml
spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/notes   # lesson 8.3
    username: notes
    password: notes            # a local lab password only
  jpa:
    hibernate:
      ddl-auto: validate       # Flyway (lesson 5.5) owns the tables, so a restart keeps your data
  threads:
    virtual:
      enabled: false           # the default: Tomcat's 200 worker threads stay visible
```

Start the app with `./mvnw spring-boot:run` and leave it running. In a second terminal, check it:

```bash
curl -s http://localhost:8080/actuator/health
```

```
{"groups":["liveness","readiness"],"status":"UP"}
```

- **`Connection refused` from curl?** The app isn't up yet. Look for `Tomcat started on port 8080`.
- **`Schema-validation: missing table [note]`?** Flyway didn't run. Lesson 5.5 sets up the migrations.
- **Port 5432 already in use?** Use `-p 5433:5432` and port 5433 in the datasource URL.

### Set up the lab: one new page and a million notes

Add one page to the app: the 20 newest notes of a notebook. `NoteRepository` gets a derived query (lesson 3.5):

```java
public interface NoteRepository extends JpaRepository<Note, Long> {
    List<Note> findTop20ByNotebookIdOrderByCreatedAtDesc(Long notebookId);
}
```

Spring Data reads the name: `Top20` keeps 20 rows, `ByNotebookId` filters on the note's notebook, and `OrderByCreatedAtDesc` puts the newest first. Then add a method to `NoteService`, and inject `NoteService` into `NotebookController` for the page:

```java
// NoteService
@Transactional(readOnly = true)
public List<NoteResponse> newestInNotebook(Long notebookId) {
    return noteRepository.findTop20ByNotebookIdOrderByCreatedAtDesc(notebookId).stream()
            .map(NoteResponse::from)
            .toList();
}

// NotebookController, which is mapped to /notebooks
@GetMapping("/{id}/notes")
public List<NoteResponse> newestNotes(@PathVariable Long id) {
    return noteService.newestInNotebook(id);
}
```

A real Notes app has years of notes, so give yours a realistic amount. Save this as `seed.sql`:

```sql
INSERT INTO notebook (name)
SELECT 'Notebook ' || n FROM generate_series(1, 1000) AS n;

INSERT INTO note (title, content, created_at, notebook_id)
SELECT 'Note ' || n, 'Some text for note ' || n,
       now() - n * interval '1 minute', 1 + n % 1000
FROM generate_series(1, 1000000) AS n;
```

- `generate_series(1, 1000)` is a PostgreSQL function that returns the numbers 1 to 1000, one row each. The `SELECT` turns every number into a new row.
- `||` joins text, so row 7 becomes `'Notebook 7'`.
- `1 + n % 1000` spreads the million notes evenly: 1,000 per notebook.

Run it with **psql**, PostgreSQL's own command-line shell. It already lives inside the container, and `-i` passes your file to it:

```bash
docker exec -i notes-db psql -U notes -d notes < seed.sql
```

```
INSERT 0 1000
INSERT 0 1000000
```

The second number is how many rows each statement added. It takes about six seconds.

## 1. What it is

Ask the new page for notebook 7 and let curl time it:

```bash
curl -s -o /dev/null -w "%{time_total}\n" http://localhost:8080/notebooks/7/notes
```

```
0.032598
```

`-o /dev/null` throws the JSON away, and `-w "%{time_total}\n"` prints how many seconds the whole request took. 33 ms: fast. But that's one person, alone, on a quiet app.

**Performance testing** means sending realistic traffic to your app on purpose, then measuring how fast it answers, how much it can handle, and how often it fails. You do it before release, so the slow page shows up in a test report and not in a user's complaint.

## 2. Why it matters

The Notes app has problems that never appear when you click through it alone. They only appear when many requests arrive together:

- **Slow SQL:** a query that reads the whole `note` table takes 30 ms alone. With 100 people at once, those reads fight over the database's CPU and each one gets slower.
- **Connection pool exhaustion:** HikariCP lends out 10 connections (lesson 8.2). If requests hold them too long, everyone else waits in line.
- **Thread saturation:** Tomcat runs each request on one of 200 worker threads. When all 200 are busy or waiting, new requests queue up.
- **Memory leaks:** memory the app keeps and never frees, like a map that only grows. It takes hours of traffic to notice.

Each one looks like "the app got slow". Performance testing finds them early, and gives you numbers to compare before and after a fix.

## 3. How it works

### 3.1 Two numbers: latency and throughput

- **Latency** is how long one request takes, from sending it to the last byte of the answer. curl's `time_total` is latency.
- **Throughput** is how many requests the app finishes per second, written **RPS** (requests per second).

They move together. While the app has spare capacity, more users means more throughput and the same latency. Once something runs out (CPU, connections, threads), throughput stops growing and latency climbs instead: requests wait their turn.

### 3.2 Break it: judge speed by one request

The 33 ms from section 1 says nothing about a busy evening. Send 200 requests, 20 at a time, and save each one's time on its own line:

```bash
seq 200 | xargs -P 20 -I{} curl -s -o /dev/null -w "%{time_total}\n" \
  http://localhost:8080/notebooks/7/notes > times.txt
```

`xargs -P 20` (lesson 8.2) keeps 20 curls running at once, like 20 people opening a notebook together. `> times.txt` writes the output to a file instead of the screen.

Actuator timed every request on the server side too (lesson 6.4). The template `{id}` has to be written `%7Bid%7D` in a URL, or Tomcat answers `400 Bad Request`:

```bash
curl -s "http://localhost:8080/actuator/metrics/http.server.requests?tag=uri:/notebooks/%7Bid%7D/notes"
```

```
{"availableTags":[{"tag":"exception","values":["none"]},{"tag":"method","values":["GET"]},{"tag":"error","values":["none"]},{"tag":"outcome","values":["SUCCESS"]},{"tag":"status","values":["200"]}],"baseUnit":"seconds","measurements":[{"statistic":"COUNT","value":204.0},{"statistic":"TOTAL_TIME","value":44.657201244},{"statistic":"MAX","value":0.42323575}],"name":"http.server.requests"}
```

204 requests (your 200, plus the ones you sent by hand) took 44.66 seconds in total. The **average** is 44.66 / 204 = 0.219 seconds: about seven times slower than one request alone.

### 3.3 Why averages lie

An average blends everyone into one number that may describe nobody. Ten requests, nine at 20 ms and one at 2,000 ms:

```text
 (9 x 20 ms + 1 x 2000 ms) / 10 = 218 ms average

 nine people waited 20 ms      one person waited 2000 ms      nobody waited 218 ms
```

**Percentiles** describe real people instead. Sort every time from fastest to slowest:

- **p50** (the median): half the requests were faster than this.
- **p95**: 95% were faster. One request in 20 was slower.
- **p99**: 99% were faster. One in 100 was slower.

With 200 times, p95 is the 190th fastest and p99 the 198th. `sort -n` sorts numbers, `head -n 190` keeps the first 190 lines, and `tail -n 1` keeps the last of those:

```bash
sort -n times.txt | head -n 190 | tail -n 1     # p95
sort -n times.txt | head -n 198 | tail -n 1     # p99
```

```
0.335858
0.427164
```

### 3.4 Fix it: measure percentiles against a target

The fix is in how you measure, not in the code yet. Put the numbers side by side:

| Measure | Value | What it tells you |
|---|---|---|
| One request alone | 0.033 s | How the page feels on an empty app |
| Average under 20 users | 0.219 s | A blend that hides the slow ones |
| p50 under 20 users | 0.230 s | What a typical person waited |
| p95 under 20 users | 0.336 s | What 1 person in 20 waited, or longer |
| p99 under 20 users | 0.427 s | What 1 person in 100 waited, or longer |

Now give the page a target, written before the test: **p95 under 200 ms, with fewer than 1% errors**. The page fails it at 0.336 s. That's the point of a performance test: a clear, repeatable "no" with a number on it, long before release.

### 3.5 Four kinds of performance test

Each kind asks one question, with its own shape of traffic over time:

```text
 smoke             load                  stress / spike          soak
 users             users                 users                   users
  │                 │    ┌──────┐         │        ┌┐             │ ┌──────────────────┐
  │ ──────          │   /        \        │ ───────┘└────         │/                    \
  └──────── time    └──────────── time    └──────────────── time  └───────────────────── time
 1 user, 30 s      ramp up, hold,        jump far above normal   normal traffic for hours
                   ramp down
```

| Test | The question it answers | Notes app example |
|---|---|---|
| Smoke | Does it work at all under a tiny load? | 1 user opens notebooks for 30 seconds |
| Load | Does it meet the target at normal busy traffic? | 100 users browse notebooks for 2 minutes |
| Stress | Where does it break as traffic keeps rising? | Add 50 users every minute until errors start |
| Spike | Does it survive a sudden jump, and recover? | 10 users jump to 200 in 10 seconds |
| Soak | Does it stay healthy for hours? | 50 users for 4 hours while you watch memory |

Run a smoke test first, every time. There's no point loading an app that fails with one user.

### 3.6 What each test catches in a Spring Boot app

| Problem | Which test shows it first | What you see |
|---|---|---|
| Slow SQL | Load | p95 climbs with the number of users, even with spare threads |
| Connection pool exhaustion | Load, spike | `hikaricp.connections.pending` above zero (lesson 8.2) |
| Thread saturation | Spike, stress | All 200 Tomcat worker threads busy; requests queue and time out |
| Memory leaks | Soak | Heap memory (Actuator's `jvm.memory.used`) grows for hours and never drops back |

Lesson 12.3 shows you how to find which one you have. First, lesson 12.2 replaces the `xargs` loop with a proper tool.

## 4. Notes app example

Before you test, write a short plan. It turns "is it fast?" into questions with numbers. Here's one for the Notes app:

| Endpoint | Test | Traffic | Target |
|---|---|---|---|
| `GET /notebooks/{id}/notes` | Load | 100 users for 2 minutes | p95 < 200 ms, errors < 1% |
| `GET /notes/{id}` | Load | 100 users for 2 minutes | p95 < 100 ms, errors < 1% |
| `POST /notes` | Smoke | 1 user for 30 seconds | Works; p95 < 200 ms |
| `GET /notebooks/{id}/notes` | Spike | 10 to 200 users in 10 seconds | No errors; p95 back under target within 1 minute |
| The whole app | Soak | 50 users for 4 hours | Heap memory stays flat |

Three rules make the results worth trusting:

1. **Realistic data.** A million notes, like production, not the three rows from your last demo.
2. **Not production.** Test a copy of the app and its database. A load test is a real load.
3. **One change at a time.** Change one thing, re-run the same test, and compare the same percentiles.

## 5. Common beginner mistakes

- **Testing one request.** A single curl measures an empty app. Use many requests at once.
- **Reporting the average.** It hides the slowest requests, which are the ones people complain about. Report p95 and p99.
- **Testing with a tiny database.** 50 notes fit in memory and every query is fast. Seed realistic volumes.
- **No target.** "It feels fast" can't fail. Write the p95 target and the error rate before you run anything.
- **Testing against production.** You become the outage. Use a copy.
- **Changing several things between runs.** When the numbers move, you won't know why.

## 6. Interview corner

### Q1. What is the difference between latency and throughput?
- **What it is:** Latency is how long one request takes. Throughput is how many requests finish per second (RPS).
- **The goal:** Know both, because an overloaded app keeps its throughput flat while latency climbs.
- **Notes app example:** One `GET /notebooks/7/notes` takes 33 ms; with 20 at once, the typical request takes 230 ms.

### Q2. Why do teams track p95 and p99 instead of the average?
- **What it is:** p95 is the time 95% of requests beat; p99, 99%. The average blends fast and slow into one number.
- **The goal:** See what the slowest users really wait, since they're the ones who complain or leave.
- **Notes app example:** 200 requests averaged 0.219 s, but p95 was 0.336 s and p99 0.427 s.

### Q3. What are the main kinds of performance test?
- **What it is:** Smoke (tiny load, does it work), load (normal busy traffic), stress and spike (beyond normal, sudden jumps), and soak (hours of normal traffic).
- **The goal:** Ask one question per test, with its own traffic shape.
- **Notes app example:** A spike from 10 to 200 users checks the notebook page survives a sudden rush.

### Q4. Which Spring Boot problems only show up under load?
- **What it is:** Slow SQL, connection pool exhaustion, thread saturation and memory leaks.
- **The goal:** Find them in a test, with numbers, instead of in production.
- **Notes app example:** The notebook page reads a million-row table; it's fine alone, and fails its 200 ms p95 target with 20 users.

## 7. Quick recap

- Performance testing sends realistic traffic on purpose and measures speed, capacity and errors before users do.
- Latency is one request's time; throughput is requests per second (RPS).
- Averages lie. Sort the times and report p95 and p99.
- Smoke, load, stress, spike and soak tests each answer one question.
- Under load, Spring Boot apps show slow SQL, connection pool exhaustion, thread saturation and memory leaks.

## 8. Next up

The `xargs` loop proved the point, but it can't ramp users up and down, check answers, or fail a build. [12.2 Hands-on load testing Spring Boot](02-load-testing-spring-boot-with-k6.md) writes real test scripts for smoke, load and spike tests, with a pass/fail line built in.
