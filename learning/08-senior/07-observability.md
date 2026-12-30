# 8.7 Observability

> Builds on: [8.6 Messaging and event-driven design](06-messaging-event-driven.md) and [6.4 Logging and Actuator](../06-mid-level/04-logging-and-actuator.md). One new note now crosses the gateway, `note-service`, PostgreSQL, Kafka and `notification-service`. This lesson adds observability to the same `notes-system` project, so you can follow that note through every hop.

## 1. What it is

Here's where this lesson ends up. You send one curl:

```bash
curl -s -X POST localhost:8080/api/notes -H "Content-Type: application/json" \
  -d '{"title": "Trace me", "content": "end to end"}'
```

Then you search the logs of all three apps for one id, and find the whole story (lines trimmed):

```text
DEBUG [api-gateway]          [4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7] DispatcherServlet : POST "/api/notes", parameters={}
DEBUG [note-service]         [4bf92f3577b34da6a3ce929d0e0e4736-1c2d3e4f5a6b7c8d] DispatcherServlet : POST "/notes", parameters={}
DEBUG [note-service]         [4bf92f3577b34da6a3ce929d0e0e4736-1c2d3e4f5a6b7c8d] DispatcherServlet : Completed 201 CREATED
INFO  [notification-service] [4bf92f3577b34da6a3ce929d0e0e4736-9e8d7c6b5a4f3e2d] NoteCreatedListener : Notify followers: new note 21 'Trace me'
```

The same `4bf92f35...` appears in three apps, even across Kafka. It's a **trace id**, and the bracket also holds a **span id** for each step. **Observability** means you can answer new questions about a running system just from what it outputs: its logs, metrics and traces.

## 2. Why it matters

- **"Saving took ten seconds."** Was it the gateway, note-service, the database, or Kafka? Without traces, you guess.
- **Matching log lines by timestamp across apps** stops working the moment two users save at once.
- **Averages hide pain.** If 99 saves take 20 ms and one takes 10 seconds, the average looks fine while that user waits.
- **Health checks say "up", not "fast".** Metrics show whether the system is actually serving people well.

## 3. How it works

### 3.1 Three signals

- **Logs** say what happened, with details: "Notify followers: new note 21".
- **Metrics** are numbers over time: how many notes per second, how slow, how many errors. They're cheap, so they drive dashboards and alerts.
- **Traces** show one request's path through every app, as timed steps.

A trace is a tree of **spans**. A span is one timed step, such as an HTTP request, a query, or a Kafka send. Every span in the tree shares one trace id:

```text
 trace 4bf92f35...    one curl, one tree of timed spans
 api-gateway             POST /api/notes          ├──────────────────────────────┤  48 ms
 note-service              POST /notes              ├────────────────────────┤      41 ms
 note-service                INSERT into note         ├──┤                           3 ms
 note-service                send note-created           ├─┤                         1 ms
 notification-service        receive note-created              ├────┤                6 ms
```

### 3.2 How the trace id travels

```text
 api-gateway           no trace header yet, so it starts trace 4bf92f35... (span A)
     │  HTTP header:   traceparent: 00-4bf92f35...-<span A>-01
     ▼
 note-service          continues the same trace (span B, child of A)
     │  Kafka header:  traceparent: 00-4bf92f35...-<span C>-01
     ▼
 notification-service  continues it again (span D, child of C)
```

- `traceparent` is the standard (W3C) header that carries the trace id between apps.
- Inside each app, the current trace id sits in the logging **MDC**, a per-thread map that the log pattern reads. That's how every log line gets it.
- **Micrometer Tracing** does all of this for Spring's HTTP server, `RestClient`, the gateway, and Kafka. You add a starter and a few settings.

### 3.3 Step 1: add an observability backend to Docker Compose

Traces and metrics need somewhere to go. `grafana/otel-lgtm` is a single container with Grafana and the stores behind it, made for local learning. Add it under `services:`:

```yaml
  observability:
    image: grafana/otel-lgtm     # Grafana + Tempo (traces) + Prometheus (metrics) + Loki (logs)
    ports:
      - "3000:3000"              # the Grafana web UI
      - "4318:4318"              # apps send traces and metrics here, over OTLP/HTTP
```

```bash
cd notes-system
docker compose up -d
```

### 3.4 Step 2: add tracing to all three apps

Add two starters to `api-gateway`, `note-service` and `notification-service`. **OpenTelemetry** is the open standard for traces and metrics. This starter connects Micrometer to it and sends data with **OTLP**, OpenTelemetry's protocol:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-actuator</artifactId>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-opentelemetry</artifactId>
</dependency>
```

Add this to each app's `application.yml`:

```yaml
management:
  tracing:
    sampling:
      probability: 1.0      # keep every trace while learning; production often keeps 0.1
  opentelemetry:
    tracing:
      export:
        otlp:
          endpoint: http://localhost:4318/v1/traces    # the observability container
logging:
  level:
    org.springframework.web.servlet.DispatcherServlet: DEBUG   # one line per request
```

Kafka needs one switch on each side, so the trace id rides in the message headers:

```yaml
spring:
  kafka:
    template:
      observation-enabled: true    # note-service: add traceparent to each message
    listener:
      observation-enabled: true    # notification-service: continue the trace from it
```

Restart all three apps. With tracing on the classpath, Spring Boot's default log pattern adds `[traceId-spanId]` to every line by itself.

### 3.5 Step 3: one curl, one id, three apps

Send the curl from section 1, copy the trace id from the gateway's log line, and look for it in the other two apps. If you started each app with `./mvnw spring-boot:run | tee ../logs/<app>.log`, one command finds them all:

```bash
grep -h 4bf92f3577b34da6a3ce929d0e0e4736 logs/*.log
```

You get the four lines from section 1. Read them top to bottom: the gateway received the request, note-service saved the note and answered `201`, and notification-service picked the event up from Kafka. Same trace id, different span ids.

### 3.6 Step 4: see the whole trace in Grafana

Open `http://localhost:3000`, go to **Explore**, choose the **Tempo** data source, and paste the trace id. Grafana draws the span tree from 3.1: each hop as a bar, with its duration. The longest bar is where the time went.

To time a step of your own, wrap it in an **observation**. One observation produces both a span in the trace and a timer metric:

```java
String content = Observation.createNotStarted("notes.format", observationRegistry)
        .lowCardinalityKeyValue("format", format)
        .observe(() -> formatter.format(title, request.content()));
```

`observationRegistry` is the `ObservationRegistry` bean, injected like any other.

### 3.7 Step 5: metrics with Micrometer

Spring Boot already measures every HTTP request as `http.server.requests` (lesson 6.4). Add a business number of your own with a `MeterRegistry` counter:

```java
@Component
public class NoteMetrics {
    private final Counter notesCreated;

    public NoteMetrics(MeterRegistry registry) {
        this.notesCreated = Counter.builder("notes.created").description("Notes saved").register(registry);
    }

    @TransactionalEventListener
    public void onNoteCreated(NoteCreatedEvent event) {
        notesCreated.increment();
    }
}
```

Expose the metrics endpoints, and ask for histograms so dashboards can show percentiles:

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health, info, metrics
  metrics:
    distribution:
      percentiles-histogram:
        http.server.requests: true     # lets dashboards compute p95 and p99
```

```bash
curl -s localhost:8081/actuator/metrics/notes.created
```

```text
{"availableTags":[],"description":"Notes saved","measurements":[{"statistic":"COUNT","value":3.0}],"name":"notes.created"}
```

The same numbers also go to the observability container every minute, over OTLP, so Grafana can chart them. Teams that pull metrics instead add `micrometer-registry-prometheus` and expose `/actuator/prometheus`.

### 3.8 What to watch, and what to alert on

- **RED for every app:** **R**ate (requests per second), **E**rrors (failed requests), **D**uration (how long they take).
- **Percentiles, not averages.** p95 is the time 95% of requests beat. It shows the slow tail an average hides.
- **Alert on what users feel,** such as "p95 of `POST /notes` above 500 ms for 5 minutes", not on CPU alone.
- **Keep metric tags low-cardinality.** `format=MARKDOWN` is fine; a note id as a tag creates a new time series per note. Put ids in logs and spans.
- **Sampling controls cost.** At `0.1`, one trace in ten is kept, which is plenty to find patterns.

### 3.9 When the trace id goes missing

The id travels with Spring-managed hops: incoming requests, `RestClient`, the gateway, and Kafka with observation on. A thread you start yourself begins with an empty MDC, so its log lines show `[]` instead of an id. Prefer Spring's executors, and check new code paths for the id in the logs.

## 4. Notes app example

The `notes-system` project after this lesson:

| Piece | What it adds |
|---|---|
| `docker-compose.yml` | `observability` (Grafana LGTM) next to `postgres` and `kafka` |
| All three apps | Actuator and OpenTelemetry starters, `sampling.probability`, OTLP endpoint, `DispatcherServlet` debug logs |
| `note-service` | `spring.kafka.template.observation-enabled`, `NoteMetrics` with `notes.created` |
| `notification-service` | `spring.kafka.listener.observation-enabled` |

A quick drill to use all three signals at once: add `Thread.sleep(1500);` inside `MarkdownNoteFormatter.format`, then create a note with `?format=MARKDOWN` through the gateway.

- **Metrics:** `http.server.requests` for `POST /notes` jumps to about 1.5 seconds. Something got slow.
- **Trace:** in Grafana, the `notes.format` span from 3.6 takes 1.5 of the request's 1.55 seconds. That's where.
- **Logs:** grep the trace id to see that exact request's lines in every app. That's what happened.

Remove the sleep when you're done.

## 5. Common beginner mistakes

- **Averages instead of percentiles.** The average hides the slow tail; watch p95 and p99.
- **High-cardinality metric tags.** A note id or user id as a tag explodes the number of time series. Use logs and spans for ids.
- **Forgetting the Kafka switches.** Without `observation-enabled`, notification-service starts a new trace and the chain breaks at Kafka.
- **Keeping every trace in production.** `probability: 1.0` is for learning; production keeps a share.
- **Logging without the trace id.** A log line you can't connect to a request is half as useful. Keep Boot's default pattern, or add the id to your own.

## 6. Interview corner

### Q1. What are the three pillars of observability?
- **What it is:** logs (what happened, with details), metrics (numbers over time) and traces (one request's path as timed spans).
- **The goal:** metrics tell you something is wrong, traces tell you where, and logs tell you exactly what happened.
- **Notes app example:** `http.server.requests` shows `POST /notes` got slow, the trace shows the `notes.format` span took 1.5 seconds, and the logs for that trace id show the request.

### Q2. How does distributed tracing work across services and Kafka?
- **What it is:** each app creates spans that share one trace id, and passes it on in the `traceparent` header over HTTP or in a message header over Kafka.
- **The goal:** follow one request across every app it touched.
- **Notes app example:** `api-gateway` starts trace `4bf92f35...`; note-service and notification-service continue it, because `spring.kafka.template.observation-enabled` and `listener.observation-enabled` are on.

### Q3. What is the Micrometer Observation API?
- **What it is:** one API that instruments a step once and produces both a timer metric and a span.
- **The goal:** no separate code for metrics and tracing, and the same names in both.
- **Notes app example:** `Observation.createNotStarted("notes.format", observationRegistry).observe(...)` times every note format, tagged with the low-cardinality `format` key.

### Q4. How do you connect logs to traces?
- **What it is:** the trace id goes into the MDC, and the log pattern prints it on every line. Spring Boot does this by default once tracing is on the classpath.
- **The goal:** jump from a slow trace to its exact log lines in every app, and back.
- **Notes app example:** `grep -h 4bf92f3577b34da6a3ce929d0e0e4736 logs/*.log` prints the gateway, note-service and notification-service lines for one curl.

## 7. Quick recap

- Logs say what, metrics say how much, traces say where. One trace id ties them together.
- A trace is a tree of spans; `traceparent` carries the trace id over HTTP and Kafka.
- `spring-boot-starter-opentelemetry` plus `sampling.probability` turns tracing on; Boot adds `[traceId-spanId]` to every log line.
- Turn on Kafka observation on both sides, or the trace breaks at the broker.
- Watch rates, errors and p95 durations; keep metric tags low-cardinality.

## 8. Next up

You now run five containers and processes by hand, in several terminals. Next you'll package all three apps as images, start the whole `notes-system` with one command, and learn how Kubernetes keeps it running: [8.8 Docker, Kubernetes basics, 12-factor apps](08-docker-kubernetes-12-factor.md).
