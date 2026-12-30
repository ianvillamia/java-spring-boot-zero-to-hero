# 8.6 Messaging and event-driven design

> Builds on: [8.5 Spring Cloud](05-spring-cloud.md), `NoteCreatedEvent` and `@TransactionalEventListener` from [8.1 Design patterns inside Spring](01-design-patterns-in-spring.md), and `@Scheduled` from [6.6 Async work and scheduling](../06-mid-level/06-async-and-scheduling.md). In 8.5, `note-service` called `notification-service` directly, and notifications were lost while it was down. This lesson adds Kafka to the same `notes-system` project.

## 1. What it is

Two lines replace the whole HTTP call from 8.5:

```java
kafkaTemplate.send("note-created", key, event);       // note-service: post the event and move on

@KafkaListener(topics = "note-created", groupId = "notification-service")   // notification-service
```

`note-service` no longer calls `notification-service`. It drops each `NoteCreatedEvent` into a **message broker**: a separate server that stores messages until readers fetch them, a bit like a post office. The broker here is **Apache Kafka**.

This style, where apps announce what happened and other apps react in their own time, is called **event-driven design**. It's the Observer pattern from 8.1, stretched across apps.

## 2. Why it matters

- **Nothing is lost during an outage.** While notification-service is down, events wait in Kafka. When it comes back, it catches up.
- **Saving a note never waits** on notification-service, not even for a timeout.
- **Adding a reader changes nothing.** A future search indexer just reads the same topic; note-service doesn't know or care.
- **New costs come with it:** delivery is eventual, the same message can arrive twice, and you run one more server.

## 3. How it works

### 3.1 Kafka in plain words: topics, partitions, keys and offsets

```text
 topic "note-created", split into 3 partitions (each one an append-only log)

 partition 0:  [ note 3 ][ note 6 ][ note 9 ]  ← new messages are added at the end
 partition 1:  [ note 1 ][ note 4 ]
 partition 2:  [ note 2 ][ note 5 ][ note 7 ][ note 8 ]
                offset 0  offset 1  offset 2   ← a message's position in its partition
```

- A **topic** is a named stream of messages, such as `note-created`.
- A topic is split into **partitions**, so several readers can work in parallel. Each partition is an ordered log.
- A message's **key** picks its partition: the same key always lands in the same partition. Keying by note id keeps one note's events in order.
- An **offset** is a message's position in its partition. Readers remember the last offset they finished.
- Kafka **keeps** messages after they're read (for 7 days by default), so a reader can come back later.

### 3.2 Consumer groups: who reads what

```text
                                 topic "note-created"
                              partition 0   partition 1   partition 2
 group "notification-service"
    instance A  ◄───────────────── p0 ────────── p1
    instance B  ◄──────────────────────────────────────────── p2
 group "search-indexer" (some day)
    instance C  ◄───────────────── p0 ────────── p1 ────────── p2
```

- A **consumer group** is all the running copies of one app. Kafka gives each partition to exactly one instance in the group, so they share the work.
- Different groups each get **every** message. notification-service and a search indexer both see every note.
- With 3 partitions, a fourth instance in the same group sits idle. Partitions cap how far one group can scale.
- Order holds only **inside** one partition, which is why the key matters.

### 3.3 Delivery: at least once

A reader fetches a message, processes it, then **commits** its offset ("done up to here"). If it crashes after processing but before committing, it reads that message again after a restart. So Kafka delivers **at least once**, and your reader must survive duplicates (section 3.8).

### 3.4 Step 1: add Kafka to Docker Compose

Add a second service under `services:` in `notes-system/docker-compose.yml`, next to `postgres`:

```yaml
  kafka:
    image: apache/kafka:4.1.0
    ports:
      - "9092:9092"
```

With no extra settings, this image starts a single-node Kafka at `localhost:9092`, which is right for apps running on your laptop. Start it and list the topics, which is empty for now:

```bash
cd notes-system
docker compose up -d
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

### 3.5 Step 2: note-service publishes `NoteCreatedEvent`

Add the Kafka starter to `note-service/pom.xml`:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-kafka</artifactId>
</dependency>
```

Tell it where Kafka is, and to send values as plain JSON:

```yaml
spring:
  kafka:
    bootstrap-servers: localhost:9092
    producer:
      value-serializer: org.springframework.kafka.support.serializer.JacksonJsonSerializer
      properties:
        spring.json.add.type.headers: false   # plain JSON; each reader picks its own class
```

Ask for the topic with 3 partitions. Spring creates it at startup if it doesn't exist yet:

```java
@Configuration
public class KafkaTopics {
    @Bean
    public NewTopic noteCreatedTopic() {
        return TopicBuilder.name("note-created").partitions(3).replicas(1).build();
    }
}
```

Now delete `NotificationClient` and `NotifyFollowersListener` from 8.5, and publish instead. `KafkaTemplate` is the bean Spring Boot gives you for sending:

```java
@Component
@RequiredArgsConstructor
public class NoteEventPublisher {
    private final KafkaTemplate<String, NoteCreatedEvent> kafkaTemplate;

    @TransactionalEventListener              // only after the note is committed (lesson 8.1)
    public void onNoteCreated(NoteCreatedEvent event) {
        kafkaTemplate.send("note-created", event.noteId().toString(), event);   // key = note id
    }
}
```

`NoteService` still publishes the same Spring event from 8.1. Only the listener changed.

### 3.6 Step 3: notification-service reads it

Add the same starter to `notification-service`. Its own `NoteCreatedEvent` record lives in `com.example.notification`, so tell the reader to turn the JSON into that class:

```yaml
spring:
  kafka:
    bootstrap-servers: localhost:9092
    consumer:
      group-id: notification-service
      auto-offset-reset: earliest      # a brand-new group starts from the oldest message
      value-deserializer: org.springframework.kafka.support.serializer.JacksonJsonDeserializer
      properties:
        spring.json.value.default.type: com.example.notification.NoteCreatedEvent
```

Replace the 8.5 HTTP endpoint with a listener. Spring calls it once for each message:

```java
@Component
public class NoteCreatedListener {
    private static final Logger log = LoggerFactory.getLogger(NoteCreatedListener.class);

    @KafkaListener(topics = "note-created", groupId = "notification-service")
    public void onNoteCreated(NoteCreatedEvent event) {
        log.info("Notify followers: new note {} '{}'", event.noteId(), event.title());
    }
}
```

### 3.7 Step 4: verify with curl and logs

Restart both apps, then create a note through the gateway:

```bash
curl -s -X POST localhost:8080/api/notes -H "Content-Type: application/json" \
  -d '{"title": "Kafka hello", "content": "my first event"}'
```

notification-service logs the event, on a thread that belongs to Kafka's listener, not to Tomcat:

```text
INFO 52310 --- [notification-service] [ntainer#0-0-C-1] ... : Notify followers: new note 12 'Kafka hello'
```

Now the test 8.5 failed. **Stop notification-service**, create three notes (each still answers `201` at once), then start it again:

```text
INFO 52977 --- [notification-service] [ntainer#0-0-C-1] ... : Notify followers: new note 13 'While you were out 1'
INFO 52977 --- [notification-service] [ntainer#0-0-C-1] ... : Notify followers: new note 15 'While you were out 3'
INFO 52977 --- [notification-service] [ntainer#0-0-C-1] ... : Notify followers: new note 14 'While you were out 2'
```

Nothing was lost. The order across notes may differ, because different keys sit in different partitions. To see where the group is in each partition, ask Kafka:

```bash
docker compose exec kafka /opt/kafka/bin/kafka-consumer-groups.sh \
  --bootstrap-server localhost:9092 --describe --group notification-service
```

`CURRENT-OFFSET` is where the group has read up to, `LOG-END-OFFSET` is the newest message, and `LAG` is the difference: how far behind the readers are. Start a second copy with `SERVER_PORT=8083` and run it again: the partitions get split between the two instances.

### 3.8 Duplicates: make the reader idempotent

At-least-once delivery means "Notify followers: new note 12" could run twice after a crash. The fix is the idea from 8.3: remember what you've done, under a unique key. Here the note id is the natural key:

```java
@KafkaListener(topics = "note-created", groupId = "notification-service")
@Transactional
public void onNoteCreated(NoteCreatedEvent event) {
    if (notifiedNoteRepository.existsById(event.noteId())) {
        log.info("Skipping duplicate event for note {}", event.noteId());
        return;
    }
    notifier.notifyFollowers(event);
    notifiedNoteRepository.save(new NotifiedNote(event.noteId()));
}
```

`NotifiedNote` is a one-column entity whose `@Id` is the note id. It lives in notification-service's **own** database (lesson 8.4), which this lab skips by only logging.

### 3.9 The dual-write problem and the outbox

note-service now writes to two systems: PostgreSQL and Kafka. They can't commit together, so one can succeed while the other fails:

- **Commit, then send** (what `NoteEventPublisher` does): if the app crashes right after the commit, the event is lost. If Kafka is down, `send` waits up to a minute for it, then fails, and the event is lost too.
- **Send, then commit:** worse. You can announce a note that then rolls back.

The standard fix is the **transactional outbox**: save the event as a row, in the **same** transaction as the note:

```java
Note saved = noteRepository.save(new Note(title, content));
outboxEventRepository.save(OutboxEvent.of("note-created", saved.getId().toString(),
        new NoteCreatedEvent(saved.getId(), saved.getTitle())));    // commits with the note, or not at all
return NoteResponse.from(saved);
```

A separate `@Scheduled` job reads unsent rows, sends each to Kafka, waits for Kafka to confirm, and marks the row sent. If it crashes in between, it sends again later. That duplicate is fine, because readers are idempotent (3.8). Kafka being down only delays events; it never loses them.

### 3.10 When a message keeps failing

A message that always throws, such as one with broken JSON, is a **poison message**. Retried forever, it blocks its whole partition. Spring for Apache Kafka's `DefaultErrorHandler` retries a few times, and with a `DeadLetterPublishingRecoverer` it then moves the message to a **dead-letter topic**, `note-created.DLT`, for a human to inspect.

### 3.11 Kafka or RabbitMQ?

| | Kafka | RabbitMQ |
|---|---|---|
| Model | A log that keeps messages; readers track offsets | Queues; a message is removed once acknowledged |
| Re-reading old messages | Yes, within the retention period | No |
| Best for | Event streams many apps read, in order per key | Task queues and flexible routing rules |

## 4. Notes app example

The whole `notes-system` after this lesson:

```text
 curl ─► api-gateway :8080 ─► note-service :8081 ──save──► PostgreSQL
                                   │ after commit: send(key = note id)
                                   ▼
                         Kafka topic "note-created" (3 partitions)
                                   │ consumer group "notification-service"
                                   ▼
                         notification-service :8082 ─► "Notify followers: new note 12 ..."
```

| App | What changed in 8.6 |
|---|---|
| `docker-compose.yml` | A `kafka` service next to `postgres` |
| `note-service` | Kafka starter, `KafkaTopics`, `NoteEventPublisher`; no more HTTP call |
| `notification-service` | Kafka starter, consumer settings, `NoteCreatedListener`; no more HTTP endpoint |

Two rules for designing events like `NoteCreatedEvent`:

- **Name facts in the past tense.** `NoteCreatedEvent` says what happened; a command like "SendEmail" tells someone what to do and couples the apps again.
- **Change shapes by adding fields.** Readers ignore fields they don't know, so adding is safe. Renaming or removing a field breaks every reader still running the old code.

## 5. Common beginner mistakes

- **Assuming each message arrives once.** Delivery is at least once; readers must skip duplicates.
- **No key, or the wrong key.** Without a key, one note's events can land in different partitions and arrive out of order.
- **More instances than partitions.** The extra instances sit idle; plan partitions for the parallelism you need.
- **Sending inside the transaction, before the commit.** If the transaction rolls back, you've announced a note that doesn't exist.
- **Retrying a poison message forever.** It blocks its partition. Retry a few times, then send it to a dead-letter topic.

## 6. Interview corner

### Q1. What is the dual-write problem and how does the outbox pattern solve it?
- **What it is:** the database and the broker can't commit together, so a note can be saved without its event, or announced without being saved. The outbox saves the event as a row in the same transaction, and a separate job sends it later.
- **The goal:** the change and its event are committed together or not at all; Kafka being down only delays the message.
- **Notes app example:** `createNote` saves the `Note` and an `OutboxEvent` for `note-created`, keyed by note id, in one transaction.

### Q2. Why must Kafka consumers be idempotent?
- **What it is:** a reader commits its offset after processing, so a crash in between replays the message. Delivery is at least once.
- **The goal:** a replayed message changes nothing the second time.
- **Notes app example:** notification-service checks `notifiedNoteRepository.existsById(noteId)` and saves a `NotifiedNote` in the same transaction, so followers hear about note 12 once.

### Q3. How do partitions and consumer groups work together?
- **What it is:** a topic is split into partitions; each partition goes to one instance of a consumer group. Different groups each read every message. Order holds only within a partition.
- **The goal:** scale reading by adding instances, while keeping each key's messages in order.
- **Notes app example:** `note-created` has 3 partitions keyed by note id. Two notification-service instances share them; a search indexer in its own group would see every note too.

### Q4. Kafka or RabbitMQ: how do you choose?
- **What it is:** Kafka keeps an ordered log that many apps can read and re-read. RabbitMQ is a queue that removes messages once acknowledged, with rich routing.
- **The goal:** match the tool to the job: event streams versus task queues.
- **Notes app example:** `NoteCreatedEvent` suits Kafka: notification-service and a future search indexer both read it, and one note's events stay in order.

## 7. Quick recap

- A broker stores messages until readers fetch them, so `note-service` no longer waits on, or even knows about, `notification-service`.
- A topic has partitions; the key picks the partition; offsets track progress; messages are kept after reading.
- A consumer group shares partitions between its instances; every group sees every message.
- Delivery is at least once, so readers must be idempotent.
- Commit-then-send can lose events; the transactional outbox saves them with the data.

## 8. Next up

One note now crosses the gateway, note-service, PostgreSQL, Kafka and notification-service. When one of them is slow, how do you find which? Next you'll follow a single curl through every hop with one trace id: [8.7 Observability](07-observability.md).
