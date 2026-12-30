# Part 8 · Senior

Identification items for [learning/08-senior](../learning/08-senior). Format: see [README.md](README.md).

## jdbc-template

- lesson: 8.1
- answer: `JdbcTemplate`
- v1: Spring's class for plain SQL that runs the fixed steps (get a connection, execute, map rows, release, translate errors) while you only supply the SQL and the row mapping.
- v2: Which Spring class is the textbook example of the Template Method pattern for running plain SQL?
- explanation: Template Method: Spring owns the boring, error-prone steps and you fill in only the part that changes.

## hikari-cp

- lesson: 8.2
- answer: `HikariCP`
- aliases: `Hikari`
- v1: Spring Boot's default JDBC connection pool, which keeps a set of open database connections ready to lend out (10 at most by default).
- v2: Under load, requests fail after waiting 30 seconds for a free database connection because all 10 pooled connections are busy. Which pool's maximum-pool-size do you look at?
- explanation: The pool size, not the thread count, caps how many queries run at once; size it to what the database can handle.

## version

- lesson: 8.3
- answer: `@Version`
- v1: JPA annotation on a counter field that turns on optimistic locking: every update checks that the number hasn't changed since the row was read.
- v2: Two people edit the same note at once, and the second save must fail instead of silently overwriting the first. Which annotation on a Long field gives you that check?
- explanation: A stale update throws ObjectOptimisticLockingFailureException; retry or tell the user.

## idempotency-key

- lesson: 8.3
- answer: `Idempotency-Key`
- aliases: `idempotency key`
- v1: A unique request header the client sends so that a retried request is recognised and its first result returned, instead of the request running twice.
- v2: The mobile app times out on POST /notes/1/like and retries; the like must count only once. Which header, holding a unique value, lets the server spot the retry?
- explanation: The server stores each key once under a unique constraint, so a repeat changes nothing; essential for anything a client may retry.

## modular-monolith

- lesson: 8.4
- answer: `modular monolith`
- v1: One deployable application split inside into business modules with enforced borders, so it could later be split into services along those borders. (two words)
- v2: The Notes app ships as one jar but keeps notes and notifications in separate modules that only talk through public APIs and events. What architecture is that? (two words)
- explanation: Clean boundaries without the cost of network calls and distributed transactions; the course's recommended starting point.

## circuit-breaker

- lesson: 8.5
- answer: `circuit breaker`
- v1: A safety switch around calls to another service: after too many failures it stops calling for a while and fails fast with a fallback. (two words)
- v2: notification-service is down, and every note save waits a full second on retries. Which Resilience4j pattern stops the calls for a while and fails fast with a fallback? (two words)
- explanation: It protects your threads and the struggling service; after a cool-down it lets a few test calls through.

## outbox

- lesson: 8.6
- answer: `transactional outbox`
- aliases: `outbox`, `outbox pattern`, `transactional outbox pattern`
- v1: The pattern that saves an event row in the same database transaction as the business change, while a separate relay publishes it to the broker later.
- v2: After a note is saved, publishing NoteCreatedEvent to Kafka sometimes fails, so the database and Kafka disagree (the dual-write problem). Which pattern fixes it?
- explanation: The event and the data commit together or not at all; consumers must still handle duplicates.

## trace-id

- lesson: 8.7
- answer: `trace id`
- aliases: `traceId`, `trace ID`
- v1: The one id shared by every span of a single request, passed between apps in the traceparent header and printed on every log line. (two words)
- v2: One curl crosses api-gateway, note-service, Kafka and notification-service. Which id do you grep for to find that request's log lines in all three apps? (two words)
- explanation: Micrometer Tracing puts it in the MDC, so Spring Boot's log pattern prints it as [traceId-spanId].

## readiness-probe

- lesson: 8.8
- answer: `readiness probe`
- aliases: `readiness`
- v1: The Kubernetes check that decides whether a pod should get traffic right now; failing it takes the pod out of the load balancer without restarting it. (two words)
- v2: While the app warms up, or while its database can't be reached, Kubernetes should stop sending it requests but not restart it. Which probe is that? (two words)
- explanation: Check dependencies here, not in the liveness probe, or a database outage restarts every pod in a loop.
