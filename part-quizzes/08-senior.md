# Part 8 · Senior — Part Quiz

Questions for [learning/08-senior](../learning/08-senior). Format: see [README.md](README.md).

## pq8-template-method

- type: identification
- lesson: 8.1
- clue: The design pattern behind JdbcTemplate and TransactionTemplate: the class runs the fixed steps for you (open, commit, clean up) and you supply only the part that changes. (two words)
- answer: `Template Method`
- aliases: `Template Method pattern`
- explanation: Proxy, Strategy and Singleton are the other patterns the lesson finds inside Spring.

## pq8-hikaricp

- type: identification
- lesson: 8.2
- clue: The database connection pool Spring Boot uses by default. Its default maximum is 10 connections, and requests wait (then time out) when the pool is empty.
- answer: `HikariCP`
- aliases: `Hikari`
- explanation: Opening database connections is slow, so the pool keeps them open and lends them out.

## pq8-performance-bottleneck

- type: recall
- lesson: 8.2
- question: Why don't virtual threads automatically make the Notes app faster?
- model_answer: Virtual threads make waiting cheap, so more requests reach the next shared limit at once: usually the
  database connection pool. The queue simply moves from Tomcat's threads to the pool, and virtual threads don't make a
  slow query fast.
- key_points:
  - They make waiting cheap, not queries fast
  - The bottleneck moves to the connection pool

## pq8-measure-first

- type: recall
- lesson: 8.2
- question: Why should you measure under load before tuning performance?
- model_answer: Guessing is the usual mistake. Metrics show the real bottleneck, such as pending connections, slow
  queries, or slow calls. Change one thing, then measure again. Tuning without measuring can make the wrong thing bigger.
- key_points:
  - Guessing picks the wrong thing to change
  - Measure, fix the slowest part, measure again

## pq8-version

- type: identification
- lesson: 8.3
- clue: Put on an entity field for optimistic locking: a conflicting write is detected, and the loser rolls back and is retried or gets a 409.
- answer: `@Version`
- explanation: Nobody waits for a lock; conflicts are found when writing instead.

## pq8-pessimistic-vs-optimistic

- type: recall
- lesson: 8.3
- question: How does pessimistic locking differ from optimistic locking for a busy likes counter?
- model_answer: Pessimistic locking, with @Lock(PESSIMISTIC_WRITE) or SELECT ... FOR UPDATE, locks the rows when they
  are read, so other transactions wait. Optimistic locking lets everyone go ahead and detects a conflict on write with a
  version column; the loser rolls back and is retried or gets 409.
- key_points:
  - Pessimistic: lock the rows (FOR UPDATE); others wait
  - Optimistic: no waiting; a conflict is detected on write
  - The optimistic loser rolls back, then retries or gets 409

## pq8-service-borders

- type: recall
- lesson: 8.4
- question: How should the borders between services be drawn?
- model_answer: By business capability, never by technical layer. Data that must change together stays inside one
  service, and services never share a database.
- key_points:
  - By business capability, not technical layer
  - Data that changes together stays in one service
  - Never share a database between services

## pq8-when-to-split

- type: recall
- lesson: 8.4
- question: When should you split a module out into its own service?
- model_answer: Only when a real sign is there: a different team is blocked by shared releases, it needs to scale
  differently, it has different reliability needs, or its borders are already stable. Start as a modular monolith; don't
  split on paper.
- key_points:
  - Split only when a real sign is there (team, scale, reliability, stable borders)
  - Start as a modular monolith; splitting early is hard to undo

## pq8-circuit-breaker

- type: identification
- lesson: 8.5
- clue: A resilience pattern with CLOSED, OPEN and HALF_OPEN states: after repeated failures it stops calling the failing service for a while to protect the caller. (two words)
- answer: `circuit breaker`
- explanation: It works with timeouts and retries; retried writes also need idempotency keys.

## pq8-transactional-outbox

- type: identification
- lesson: 8.6
- clue: The pattern that solves the dual-write problem between the database and the message broker: the event is saved in a table in the same database transaction and published afterwards.
- answer: `transactional outbox`
- aliases: `outbox`, `outbox pattern`, `transactional outbox pattern`
- explanation: Either both the change and the event are saved, or neither is.

## pq8-at-least-once

- type: recall
- lesson: 8.6
- question: Message delivery is usually at-least-once. How does a consumer stay correct?
- model_answer: The same message can arrive more than once, so the consumer must be idempotent: it keeps a table of the
  event ids it has already processed and skips any id it has already seen.
- key_points:
  - The consumer must be idempotent
  - Store processed event ids; skip any id already seen

## pq8-kafka-ordering

- type: recall
- lesson: 8.6
- question: How does Kafka keep messages in order?
- model_answer: Kafka keeps order only inside one partition. Messages with the same key always go to the same partition,
  so key events by note id to keep that note's events in order. Events for different notes may be processed in any
  order.
- key_points:
  - Order holds only inside one partition
  - Same key goes to the same partition, so key by note id

## pq8-consumer-group

- type: identification
- lesson: 8.6
- clue: In Kafka, all the running copies of one app that share a topic's partitions, so each partition is read by exactly one of them; a second such set gets every message again. (two words)
- answer: `consumer group`
- aliases: `consumer groups`
- explanation: Partitions cap how many copies can share the work; extra copies sit idle.

## pq8-observability-signals

- type: recall
- lesson: 8.7
- question: What joins logs, metrics and traces together across services?
- model_answer: The trace id. A trace is a tree of timed spans that share one trace id, passed between services in the
  traceparent header and in message headers. Putting the trace id in every log line joins the signals.
- key_points:
  - A shared trace id across all spans
  - Passed on in the traceparent header and message headers
  - Written into every log line

## pq8-trace-id

- type: identification
- lesson: 8.7
- clue: The one id shared by every span of a single request, carried between apps in the traceparent header and printed on each log line, so you can follow that request end to end. (two words)
- answer: `trace id`
- aliases: `traceId`, `trace ID`
- explanation: Spring Boot adds it to the log pattern once tracing is on, next to the span id.

## pq8-readiness-vs-liveness

- type: recall
- lesson: 8.8
- question: In Kubernetes, what is the difference between a readiness probe and a liveness probe?
- model_answer: Readiness controls traffic: while it fails, the pod gets no requests. Liveness controls restarts: when it
  fails, Kubernetes restarts the container. Spring Boot's Actuator provides both, and together with rolling updates and
  graceful shutdown they give zero-downtime releases.
- key_points:
  - Readiness controls traffic
  - Liveness controls restarts
  - Actuator provides both endpoints
