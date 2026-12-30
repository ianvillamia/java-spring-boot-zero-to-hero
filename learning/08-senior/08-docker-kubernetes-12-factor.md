# 8.8 Docker, Kubernetes basics, 12-factor apps

> Builds on: [8.7 Observability](07-observability.md), Docker and Compose from [8.3 Concurrency and data consistency](03-concurrency-and-consistency.md) and [8.5 Spring Cloud](05-spring-cloud.md), environment variables from [2.6 Profiles and configuration](../02-spring-core/06-profiles-and-configuration.md), and health checks from [6.4 Logging and Actuator](../06-mid-level/04-logging-and-actuator.md). This lesson packages the `notes-system` project, runs it with one command, and shows how Kubernetes keeps it healthy.

## 1. What it is

Put this file, named `Dockerfile`, in `note-service/`:

```dockerfile
FROM eclipse-temurin:21-jre
RUN groupadd --system notes && useradd --system --gid notes notes
USER notes
WORKDIR /app
COPY target/*.jar app.jar
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "app.jar"]
```

```bash
cd notes-system/note-service
./mvnw package -DskipTests          # builds the jar into target/
docker build -t note-service:1.0 .  # bakes Java 21 and the jar into an image
```

Since 8.3 you've run other people's images: `postgres:18`, `apache/kafka`. Now you build your own. An **image** packs your app with everything it needs to run. **Docker Compose** starts many containers together, and **Kubernetes** runs them across many machines and keeps them healthy.

## 2. Why it matters

- **"Works on my machine" goes away.** The image carries the exact Java version and jar, so it runs the same on a laptop, in CI, and in production.
- **A new teammate runs the whole system with one command** instead of five terminals.
- **Crashes heal themselves.** Kubernetes restarts dead containers and replaces missing copies, but only if the app reports its health honestly.
- **Releases don't drop requests,** as long as the app starts fast, stops gracefully, and keeps no state in memory. Those are the twelve-factor rules.

## 3. How it works

### 3.1 Images and containers

```text
 Dockerfile ──docker build──► image note-service:1.0 ──docker run──► container 1 (running)
 (the recipe)                 read-only layers:       ──docker run──► container 2 (running)
                              Ubuntu + Java 21, then
                              your jar on top         one image, any number of containers
```

- Each Dockerfile line adds a **layer** of file changes. Docker caches layers, so a rebuild after a code change only redoes the jar layer.
- The **tag** (`1.0`) is a version label. Teams push images to a **registry** that servers pull from.
- `USER notes` runs the app as a normal user, not the all-powerful `root`.
- The JVM sees the container's memory limit and, by default, uses about a quarter of it for the heap. Teams often raise that with `-XX:MaxRAMPercentage=75`.

No Dockerfile at all is also an option: `./mvnw spring-boot:build-image` builds a well-layered image with Cloud Native Buildpacks.

### 3.2 Step 1: one Dockerfile per app

Copy the same `Dockerfile` into `api-gateway/` and `notification-service/`, changing `EXPOSE` to `8080` and `8082`. `COPY target/*.jar` picks up whichever jar Maven built, so the rest stays identical. Then build all three jars:

```bash
cd notes-system
for app in api-gateway note-service notification-service; do
  (cd $app && ./mvnw -q package -DskipTests)
done
```

### 3.3 Step 2: run the whole system with Docker Compose

Inside Compose, containers reach each other by **service name**: `postgres`, `kafka`, `observability`. `localhost` inside a container means that container itself. So each app gets its addresses from environment variables, which Spring Boot maps onto properties (lesson 2.6):

```yaml
  note-service:
    build: ./note-service
    ports:
      - "8081:8081"                  # published only to check health while learning
    environment:
      SPRING_DATASOURCE_URL: jdbc:postgresql://postgres:5432/notes
      SPRING_KAFKA_BOOTSTRAP_SERVERS: kafka:9092
      MANAGEMENT_OPENTELEMETRY_TRACING_EXPORT_OTLP_ENDPOINT: http://observability:4318/v1/traces
      MANAGEMENT_OTLP_METRICS_EXPORT_URL: http://observability:4318/v1/metrics
    restart: on-failure              # retry until PostgreSQL and Kafka are up
    depends_on: [postgres, kafka]
```

```yaml
  notification-service:
    build: ./notification-service
    environment:
      SPRING_KAFKA_BOOTSTRAP_SERVERS: kafka:9092
      MANAGEMENT_OPENTELEMETRY_TRACING_EXPORT_OTLP_ENDPOINT: http://observability:4318/v1/traces
      MANAGEMENT_OTLP_METRICS_EXPORT_URL: http://observability:4318/v1/metrics
    restart: on-failure
    depends_on: [kafka]
```

```yaml
  api-gateway:
    build: ./api-gateway
    ports:
      - "8080:8080"                  # the one door clients use
    environment:
      NOTE_SERVICE_URL: http://note-service:8081
      MANAGEMENT_OPENTELEMETRY_TRACING_EXPORT_OTLP_ENDPOINT: http://observability:4318/v1/traces
      MANAGEMENT_OTLP_METRICS_EXPORT_URL: http://observability:4318/v1/metrics
    depends_on: [note-service]
```

`NOTE_SERVICE_URL` is the placeholder you put in the gateway route back in 8.5. Kafka needs one change too. It tells every client which address to connect to, its **advertised listener**, and that must now be `kafka:9092`. Replace the 8.6 `kafka` block with this full single-node setup:

```yaml
  kafka:
    image: apache/kafka:4.1.0
    environment:
      CLUSTER_ID: 4L6g3nShT-eMCtK--X86sw
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://kafka:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@kafka:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
```

Setting these variables replaces the image's built-in defaults, so the whole set goes together. From now on, run the apps in Compose rather than from your IDE. Start everything and try the front door:

```bash
docker compose up -d --build
docker compose ps
curl -s -X POST localhost:8080/api/notes -H "Content-Type: application/json" \
  -d '{"title": "Shipped", "content": "running in containers"}'
docker compose logs notification-service | grep "Notify followers"
```

```text
notification-service-1  | ... [notification-service] [ntainer#0-0-C-1] [...] ... : Notify followers: new note 1 'Shipped'
```

### 3.4 Kubernetes in a few objects

Kubernetes runs containers across a group of machines, called a **cluster**. You describe what you want in YAML files, and it keeps making reality match:

```text
 Deployment note-service: "keep 2 copies running"     ConfigMap: settings
   ├── Pod note-service-7c9f4-abcde  (one container)  Secret:    passwords
   └── Pod note-service-7c9f4-fghij  (one container)      │ become environment variables
            ▲                                             ▼ in each container
 Service note-service: one stable name, spreads requests over the pods that are ready
```

- A **Pod** wraps one running container. Pods come and go.
- A **Deployment** keeps N identical pods running and replaces any that die.
- A **Service** gives those pods one stable name, `note-service`, like Compose's service names.
- A **ConfigMap** holds settings and a **Secret** holds passwords. Both become environment variables, the same ones Compose set.

### 3.5 Probes: readiness and liveness

Kubernetes asks each pod two questions, and Spring Boot's Actuator answers both:

- **Readiness, "should I get traffic right now?"** `/actuator/health/readiness`. While it fails, the Service sends no requests to the pod, but nothing restarts.
- **Liveness, "are you stuck and need a restart?"** `/actuator/health/liveness`. When it fails, Kubernetes restarts the container.

Never let a database outage fail **liveness**: every pod would restart in a loop while the database is down, and restarting doesn't fix the database. Put the database in **readiness** instead:

```yaml
management:
  endpoint:
    health:
      group:
        readiness:
          include: readinessState, db   # not ready while PostgreSQL is unreachable
```

Check both in Compose, where note-service's port 8081 is published:

```bash
curl -s localhost:8081/actuator/health/readiness
curl -s localhost:8081/actuator/health/liveness
```

Each answers `{"status":"UP"}`. Stop PostgreSQL with `docker compose stop postgres` and readiness turns `DOWN` with status `503`, while liveness stays `UP`.

### 3.6 Step 3: note-service on Kubernetes

You need a local cluster. Docker Desktop's built-in Kubernetes is the easiest: it can use images you built locally, and pods reach your laptop's published ports at `host.docker.internal`. Check `kubectl version --client`, then make a `k8s/` folder with four files:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: note-service-config
data:
  SPRING_DATASOURCE_URL: jdbc:postgresql://host.docker.internal:5432/notes
```

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: note-service-secret
type: Opaque
stringData:
  SPRING_DATASOURCE_USERNAME: notes
  SPRING_DATASOURCE_PASSWORD: notes     # lab only: real secrets come from a vault, never Git
```

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: note-service
spec:
  replicas: 2                           # keep two copies running
  selector:
    matchLabels: { app: note-service }
  template:
    metadata:
      labels: { app: note-service }
    spec:
      containers:
        - name: note-service
          image: note-service:1.0
```

Below `image:`, at the same indentation, the container gets its settings and both probes:

```yaml
          envFrom:
            - configMapRef: { name: note-service-config }
            - secretRef: { name: note-service-secret }
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8081 }
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: 8081 }
            initialDelaySeconds: 30
```

```yaml
apiVersion: v1
kind: Service
metadata:
  name: note-service
spec:
  selector: { app: note-service }       # send requests to pods with this label
  ports:
    - port: 8081
```

```bash
kubectl apply -f k8s/
kubectl get pods                         # two pods, READY 1/1 once readiness passes
kubectl port-forward service/note-service 18081:8081
curl -s localhost:18081/actuator/health/readiness
```

Delete one pod with `kubectl delete pod <name>` and run `kubectl get pods` again: the Deployment starts a replacement right away. Kafka isn't reachable from the cluster in this setup, so note-service logs Kafka warnings; that's fine for exploring.

### 3.7 Rolling updates and graceful shutdown

Change the image to `note-service:1.1` and apply again. Kubernetes replaces pods one at a time:

1. It starts a new pod with 1.1 and waits until its **readiness** passes.
2. The Service starts sending it requests.
3. It sends `SIGTERM` to an old 1.0 pod. Spring Boot shuts down **gracefully** by default: it stops taking new requests and lets running ones finish.
4. It repeats until every pod runs 1.1.

For a while, 1.0 and 1.1 run side by side against the same database. So database changes must work with both: add a column first, and remove the old one in a later release.

### 3.8 Scaling has side effects

- **Connections multiply.** 6 pods with 10 pooled connections each is 60 PostgreSQL sessions (lesson 8.2).
- **Scheduled jobs multiply.** An `@Scheduled` outbox publisher (lesson 8.6) runs in every pod at once. Give it a lock, for example with the ShedLock library, so one pod does the work.
- **Requests and limits** tell Kubernetes how much CPU and memory each pod needs and may use, so it can place pods on machines with room.

### 3.9 The twelve-factor rules, applied to notes-system

The twelve-factor app is a short checklist for apps that run well in containers. Here's each rule in `notes-system`:

| Factor | The rule | In notes-system |
|---|---|---|
| **I. Codebase** | One codebase per app, many deploys | Each app has its own folder and image; the same image runs everywhere |
| **II. Dependencies** | Declare them all | `pom.xml` lists every starter; the image brings Java 21 |
| **III. Config** | Keep config in the environment | `SPRING_DATASOURCE_URL` and `NOTE_SERVICE_URL` come from Compose, ConfigMaps and Secrets |
| **IV. Backing services** | Treat them as attached resources | PostgreSQL, Kafka and Grafana change by changing a URL |
| **V. Build, release, run** | Keep the stages separate | `mvnw package`, then `docker build`, then `docker compose up` or `kubectl apply` |
| **VI. Processes** | Run stateless processes | Notes live in PostgreSQL, never in a pod's memory |
| **VII. Port binding** | The app serves HTTP itself | Embedded Tomcat on 8081; no server to install |
| **VIII. Concurrency** | Scale out by adding processes | `replicas: 2`, and more notification-service instances in its consumer group |
| **IX. Disposability** | Start fast, stop gracefully | Graceful shutdown on `SIGTERM`; `restart: on-failure` |
| **X. Dev/prod parity** | Keep environments alike | Real PostgreSQL 18 and Kafka in Compose, not H2 |
| **XI. Logs** | Write logs to stdout | Boot logs to the console; Docker and Kubernetes collect it |
| **XII. Admin processes** | Run one-off tasks as their own process | Database changes go through Flyway, not hand-typed SQL |

## 4. Notes app example

The finished `notes-system`, built across lessons 8.5 to 8.8:

```text
notes-system/
├── docker-compose.yml        postgres, kafka, observability, and the three apps
├── api-gateway/              Dockerfile, pom.xml, src/   (8.5)
├── note-service/             Dockerfile, pom.xml, src/   (8.3, 8.5, 8.6, 8.7)
├── notification-service/     Dockerfile, pom.xml, src/   (8.5, 8.6, 8.7)
└── k8s/                      note-service: ConfigMap, Secret, Deployment, Service
```

One full check, from a clean start:

```bash
cd notes-system
docker compose up -d --build
curl -s -X POST localhost:8080/api/notes -H "Content-Type: application/json" \
  -d '{"title": "End to end", "content": "gateway, service, Kafka, notification"}'
docker compose logs notification-service | grep "End to end"
curl -s localhost:8081/actuator/health/readiness
docker compose down                     # stop everything; add -v to delete the data too
```

| Lesson | What it added to notes-system |
|---|---|
| 8.5 | `api-gateway` routing `/api/notes/**`, `notification-service`, PostgreSQL in Compose, retry and a circuit breaker |
| 8.6 | Kafka in Compose; `NoteCreatedEvent` sent with `KafkaTemplate`, read with `@KafkaListener` |
| 8.7 | Tracing and metrics in all three apps; one trace id across every hop; Grafana in Compose |
| 8.8 | A `Dockerfile` per app, everything in Compose, and Kubernetes objects with probes |

## 5. Common beginner mistakes

- **Using `localhost` between containers.** Inside a container it means that container itself. Use the Compose service name or the Kubernetes Service name.
- **Checking the database in liveness.** A database outage then restarts every pod in a loop. Put the database in readiness.
- **Baking config or passwords into the image.** The same image must run everywhere; pass settings as environment variables and passwords as Secrets.
- **Keeping state in memory.** Each pod has its own memory, and pods are replaced all the time. Keep data in PostgreSQL.
- **Running as root inside the container.** Add a normal user and switch to it with `USER`.

## 6. Interview corner

### Q1. What is the difference between an image and a container?
- **What it is:** an image is a read-only, layered package built once from a Dockerfile. A container is a running copy of an image; one image can run as many containers.
- **The goal:** build once, then run the exact same thing on every machine.
- **Notes app example:** `docker build -t note-service:1.0 .` makes one image; Compose runs it as one container, and the Kubernetes Deployment runs it as two pods.

### Q2. What do readiness and liveness probes do, and how do they map to Spring Boot?
- **What it is:** readiness decides whether a pod gets traffic; liveness decides whether it gets restarted. Actuator serves `/actuator/health/readiness` and `/actuator/health/liveness`.
- **The goal:** send requests only to pods that can serve them, and restart only pods that are truly stuck.
- **Notes app example:** note-service adds `db` to its readiness group, so stopping PostgreSQL makes it not ready (`503`) while liveness stays `UP`, and no pod restarts in a loop.

### Q3. What happens during a rolling update, and how do you avoid cutting off requests?
- **What it is:** Kubernetes starts a new pod, waits for readiness, then sends `SIGTERM` to an old one, repeating until all are replaced. Old and new versions run side by side for a while.
- **The goal:** release with zero downtime.
- **Notes app example:** Spring Boot's graceful shutdown lets in-flight `POST /notes` requests finish after `SIGTERM`, and database changes are added before old code is removed.

### Q4. Name some twelve-factor principles and how Spring Boot supports them.
- **What it is:** config in the environment, stateless processes, port binding, disposability, dev/prod parity, and logs to stdout, among others.
- **The goal:** apps that are easy to run, scale and replace on any platform.
- **Notes app example:** `SPRING_DATASOURCE_URL` comes from Compose or a ConfigMap through relaxed binding, embedded Tomcat binds port 8081, and Boot logs to the console.

## 7. Quick recap

- A Dockerfile builds an image; an image runs as any number of containers. Run as a normal user.
- Docker Compose runs the whole `notes-system`; containers find each other by service name.
- Kubernetes: Deployments keep pods running, Services give them a stable name, ConfigMaps and Secrets supply the environment.
- Readiness controls traffic, liveness controls restarts; the database belongs in readiness only.
- Twelve-factor apps keep config in the environment, keep no state in memory, start fast and stop gracefully.

## 8. Next up

Part 8 ends here: you built and shipped a small system of three apps. Part 9 goes deep on proving code works, starting with why teams test and how the test pyramid shapes a test suite: [9.1 Why we test, and the test pyramid](../09-testing/01-why-we-test-and-the-test-pyramid.md).
