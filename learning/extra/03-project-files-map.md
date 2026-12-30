# E.3 A map of the files in a Spring Boot project

> Builds on: [E.1 Build tools and config files](01-build-tools-and-config.md) and [E.2 What is a classpath](02-what-is-a-classpath.md). When you open a new Spring Boot project, there are many files you didn't write. This lesson goes through each one: what it is, who reads it, and whether you should edit it.

## TL;DR

### Quick mental map: "I need to... → it goes in..."

```
Add a library (PostgreSQL, Lombok)?   → pom.xml
Change the Java version?              → pom.xml
Change how the jar is built?          → pom.xml

Change the port?                      → application.yml
Set the database URL?                 → application.yml
Change log levels?                    → application.yml
Add my own setting (transfer limit)?  → application.yml

A value only for dev or only for prod? → application-dev.yml / application-prod.yml
A password or API key?                 → environment variable, referenced as ${DB_PASSWORD}
Write app code?                        → src/main/java
Write a test?                          → src/test/java
```

**In one line:** *what the app is made of* goes in `pom.xml`, *how the app behaves* goes in `application.yml`, and *secrets* stay outside in environment variables.

In a Maven project, you'll mostly touch **two** config files:

| File | What it says | Read when | Node comparison |
|---|---|---|---|
| `pom.xml` | **What the app is made of:** libraries, Java version, how to build the jar. | Build time, by Maven | like `package.json` |
| `application.yml` **or** `application.properties` | **How the app behaves:** port, database URL, logging, your own settings. | Runtime, by Spring Boot | like a config file |

- **`application.yml` and `application.properties` are the same file in two formats.** Pick one. If both exist, `.properties` wins. This course uses `application.yml`.
- **Each environment gets a profile file:** `application-dev.yml`, `application-prod.yml`. Turn one on with `spring.profiles.active=dev`. Its values override the main file.
- **Secrets never go in the file.** Write `password: ${DB_PASSWORD}`, and the real value comes from an environment variable (like `.env` values in Node, never committed).
- (Gradle projects use `build.gradle` instead of `pom.xml`. Everything else is the same. See 3.1.)

Same setting, both formats:

```properties
# application.properties
server.port=8080
bank.transfer-limit=50000
spring.datasource.password=${DB_PASSWORD}
```

```yaml
# application.yml
server:
  port: 8080
bank:
  transfer-limit: 50000
spring:
  datasource:
    password: ${DB_PASSWORD}
```

## Contents

1. What it is
2. Why it matters
3. The files, folder by folder (starts with: pick your path, Maven or Gradle)
4. application.properties vs application.yml
5. Which file do I edit when...
6. Banking example
7. Common beginner mistakes
8. Interview corner
9. Quick recap

## 1. What it is

A Spring Boot project is a folder with a fixed layout. Every file in it is read by **one of five readers**:

| Reader | When it reads | Example files |
|---|---|---|
| **The build tool** (Maven or Gradle) | When you build or run the app | `pom.xml`, `build.gradle`, `gradle.properties` |
| **Spring Boot** | When the app starts and runs | `application.yml`, `logback-spring.xml` |
| **Git** | When you commit | `.gitignore` |
| **Docker** | When you build or start containers | `Dockerfile`, `compose.yaml` |
| **The CI pipeline** (GitLab, GitHub) | When you push code | `.gitlab-ci.yml` |

**The one question to ask about any file:** *who reads it?* That tells you what it's for.

## 2. Why it matters

- You stop being afraid of files you didn't write.
- You put a setting in the **right** file the first time. A setting in the wrong file is silently ignored.
- You know which files to commit and which ones are generated and should be ignored.

## 3. The files, folder by folder

### 3.1 Pick your path: Maven or Gradle

A project uses **either** Maven **or** Gradle, never both. Only three things change between them:

- the **build files**
- the **wrapper** (a pinned copy of the build tool)
- the **output folder**

Everything under `src/`, plus the team files (`.gitignore`, `Dockerfile`, and so on), is **the same in both paths**.

**How to tell which path you're on:** look at the project's top folder.

- `pom.xml` is there → **Path A: Maven**
- `build.gradle` or `build.gradle.kts` is there → **Path B: Gradle**

Follow your path below and skip the other one.

#### Path A: Maven

```
bank-app/
├── pom.xml                  build file: libraries, Java version, plugins (XML)
├── mvnw, mvnw.cmd           wrapper scripts (Mac/Linux, Windows)
├── .mvn/wrapper/
│   └── maven-wrapper.properties   which Maven version to use
├── src/                     same in both paths (see 3.3 to 3.5)
└── target/                  generated output, never committed
    └── bank-app-0.0.1-SNAPSHOT.jar
```

| Maven file | What it is | Edit it? |
|---|---|---|
| `pom.xml` | **Maven's** build file. Lists your libraries (dependencies), the Java version, and plugins. Written in XML. | Yes, when you add a library |
| `mvnw`, `mvnw.cmd`, `.mvn/wrapper/maven-wrapper.properties` | Maven wrapper. `./mvnw` downloads and runs the exact Maven version the project expects, so you don't need Maven installed. | No |
| `target/` | Compiled classes and the final `.jar`. | Never commit |

Libraries are downloaded to `~/.m2/repository` on your computer (see E.2).

#### Path B: Gradle

```
bank-app/
├── build.gradle             build file (Groovy)  or  build.gradle.kts (Kotlin)
├── settings.gradle          project name and modules
├── gradle.properties        settings for Gradle itself (optional)
├── gradlew, gradlew.bat     wrapper scripts (Mac/Linux, Windows)
├── gradle/wrapper/
│   ├── gradle-wrapper.jar
│   └── gradle-wrapper.properties  which Gradle version to use
├── src/                     same in both paths (see 3.3 to 3.5)
├── .gradle/                 Gradle's local cache, never committed
└── build/                   generated output, never committed
    └── libs/bank-app-0.0.1-SNAPSHOT.jar
```

| Gradle file | What it is | Edit it? |
|---|---|---|
| `build.gradle` / `build.gradle.kts` | **Gradle's** build file. Same job as `pom.xml`, written as a Groovy (`.gradle`) or Kotlin (`.kts`) script. | Yes, when you add a library |
| `settings.gradle` | Names the project and lists sub-projects (modules) if there are several. | Rarely |
| `gradle.properties` | Settings **for Gradle itself**, such as memory (`org.gradle.jvmargs=-Xmx2g`) or shared version numbers. **Not** for app settings. | Rarely |
| `gradlew`, `gradlew.bat`, `gradle/wrapper/` | Gradle wrapper. `./gradlew` downloads and runs the exact Gradle version the project expects. The `.properties` file holds that version. | Only to upgrade Gradle |
| `build/` | Compiled classes and the final `.jar` (in `build/libs/`). Gradle may also make a `-plain.jar` there; ignore it, it's the one without libraries. | Never commit |
| `.gradle/` | Gradle's local cache for this project. | Never commit |

Libraries are downloaded to `~/.gradle/caches` on your computer (see E.2).

#### Side by side: the same job on each path

| Job | Path A: Maven | Path B: Gradle |
|---|---|---|
| Build file | `pom.xml` | `build.gradle` / `build.gradle.kts` |
| Extra build settings | (inside `pom.xml`) | `settings.gradle`, `gradle.properties` |
| Wrapper version file | `.mvn/wrapper/maven-wrapper.properties` | `gradle/wrapper/gradle-wrapper.properties` |
| Run the app | `./mvnw spring-boot:run` | `./gradlew bootRun` |
| Run the tests | `./mvnw test` | `./gradlew test` |
| Build the jar | `./mvnw clean package` | `./gradlew build` |
| Where the jar lands | `target/` | `build/libs/` |
| See the library list | `./mvnw dependency:tree` | `./gradlew dependencies` |
| Library cache on your computer | `~/.m2/repository` | `~/.gradle/caches` |

`.cmd` / `.bat` are for Windows; the files without an extension are for Mac and Linux. **Commit** the wrapper files so the whole team uses the same version.

### 3.2 Same in both paths: the full project

Whichever path you picked, the rest of the project looks like this:

```
bank-app/
├── (your path's build and wrapper files from above)
├── .gitignore
├── README.md / HELP.md
├── Dockerfile                       (optional)
├── compose.yaml                     (optional)
├── .gitlab-ci.yml                   (optional)
├── .env                             (optional, never committed)
├── src/
│   ├── main/
│   │   ├── java/com/bank/...        your code
│   │   └── resources/
│   │       ├── application.yml      (or application.properties)
│   │       ├── application-dev.yml
│   │       ├── application-prod.yml
│   │       ├── db/migration/        (Flyway SQL scripts)
│   │       ├── static/              (CSS, JS, images)
│   │       ├── templates/           (HTML pages)
│   │       └── logback-spring.xml   (optional)
│   └── test/
│       ├── java/com/bank/...        your tests
│       └── resources/
│           └── application-test.yml
├── (your path's output folder: target/ or build/)
└── .idea/  *.iml                    (editor files, usually not committed)
```

### 3.3 Your code (read by the compiler)

| Folder | What goes there |
|---|---|
| `src/main/java` | Your application code: controllers, services, repositories, entities, and the main `@SpringBootApplication` class. |
| `src/test/java` | Your tests. They are never packaged into the final app. |

### 3.4 Resources (read by Spring Boot at runtime)

Everything in `src/main/resources` is copied onto the classpath (see E.2).

| File or folder | What it is | Edit it? |
|---|---|---|
| `application.properties` **or** `application.yml` | The **app's settings**: port, database URL, logging, your own business settings. Same job, two formats (see section 4). | Yes, often |
| `application-dev.yml`, `application-prod.yml` | **Profile** files: settings for one environment. They override the main file when that profile is active (`spring.profiles.active=dev`). | Yes |
| `db/migration/V1__create_accounts.sql` | **Flyway** scripts that create and change database tables, run in order by version number. (Liquibase uses `db/changelog/` instead.) | Add new ones; never edit one that already ran |
| `schema.sql`, `data.sql` | Simple scripts Spring can run at startup to create tables and sample data. Mostly for demos; real projects use Flyway. | Sometimes |
| `static/` | Files sent to the browser as they are: CSS, JavaScript, images. | If you have a web page |
| `templates/` | HTML templates (Thymeleaf) filled with data on the server. | If you have a web page |
| `logback-spring.xml` | Detailed logging setup (log format, log files). Simple log levels can live in `application.yml` instead. | Rarely |
| `messages.properties` | Text for users, such as error messages, in one place (and per language). | Sometimes |
| `banner.txt` | The ASCII art printed at startup. | Just for fun |

### 3.5 Test resources

| File | What it is |
|---|---|
| `src/test/resources/application-test.yml` | Settings used only by tests, for example a test database. Turned on with `@ActiveProfiles("test")`. |

### 3.6 Project and team files

| File | Read by | What it is | Commit it? |
|---|---|---|---|
| `.gitignore` | Git | List of files Git should **not** track (`target/`, `build/`, `.idea/`, `.env`). | Yes |
| `README.md` | People | How to run and understand the project. (`HELP.md` is a starter file from Spring Initializr; you can delete it.) | Yes |
| `Dockerfile` | Docker | Recipe for packaging the app into a container image. | Yes |
| `compose.yaml` / `docker-compose.yml` | Docker Compose | Starts the app's helpers locally, such as PostgreSQL. Spring Boot can start it for you with `spring-boot-docker-compose`. | Yes |
| `.gitlab-ci.yml` | GitLab CI | The pipeline: build, test, and deploy steps that run on every push. | Yes |
| `.env` | Docker Compose, some tools | Local secrets and environment variables, such as `DB_PASSWORD`. | **Never** |

### 3.7 Generated files (made by tools)

| Folder or file | Made by | Commit it? |
|---|---|---|
| `target/` | Path A (Maven): compiled classes and the final `.jar` | Never |
| `build/` | Path B (Gradle): compiled classes and the final `.jar` | Never |
| `.gradle/` | Path B (Gradle): its local cache for this project | Never |
| `.idea/`, `*.iml` | IntelliJ IDEA: editor settings | Usually not |
| `.vscode/` | VS Code: editor settings | Usually not |

If you delete these, the tools simply make them again.

## 4. application.properties vs application.yml

They do **exactly the same job**. Only the format is different. Pick one per project.

**application.properties**: one setting per line, with dots.

```properties
server.port=8080
spring.datasource.url=jdbc:postgresql://localhost:5432/bank
spring.datasource.username=bank_user
spring.datasource.password=${DB_PASSWORD}
logging.level.com.bank=DEBUG
bank.transfer.daily-limit=50000
```

**application.yml**: the same settings, grouped by indentation.

```yaml
server:
  port: 8080

spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/bank
    username: bank_user
    password: ${DB_PASSWORD}

logging:
  level:
    com.bank: DEBUG

bank:
  transfer:
    daily-limit: 50000
```

| | `.properties` | `.yml` |
|---|---|---|
| Format | Flat, `key=value` | Nested, by indentation |
| Repeats | Writes `spring.datasource.` again on every line | Writes `spring:` once |
| Lists | `bank.branches[0]=Makati` | `- Makati` |
| Easy mistake | Typos in long keys | Wrong indentation, or tabs instead of spaces |

- If **both** files exist in the same folder, Spring reads both, and `.properties` wins when the same key is in both. Avoid this; it is confusing.
- `.yml` and `.yaml` are the same thing.

## 5. Which file do I edit when...

| I want to... | Edit this |
|---|---|
| Add a library (for example, the PostgreSQL driver) | `pom.xml` or `build.gradle` |
| Change the Java version | `pom.xml` or `build.gradle` |
| Change the server port | `application.yml` |
| Point the app at a different database | `application.yml` (or the profile file) |
| Use different settings in dev and prod | `application-dev.yml` and `application-prod.yml` |
| Add a business setting like a transfer limit | `application.yml`, read with `@Value` or `@ConfigurationProperties` |
| Create or change a database table | A new Flyway script in `db/migration/` |
| Give Gradle more memory | `gradle.properties` |
| Upgrade Gradle itself | `gradle/wrapper/gradle-wrapper.properties` |
| Keep a file out of Git | `.gitignore` |
| Run PostgreSQL locally | `compose.yaml` |
| Change what runs on every push | `.gitlab-ci.yml` |
| Store a local password | `.env` or an environment variable, never a committed file |

## 6. Banking example

The bank adds a daily transfer limit that is lower in dev for testing:

1. **Build file:** nothing to change; no new library is needed.
2. **`application.yml`:** the normal value.

   ```yaml
   bank:
     transfer:
       daily-limit: 50000
   ```

3. **`application-dev.yml`:** a smaller value for testing.

   ```yaml
   bank:
     transfer:
       daily-limit: 1000
   ```

4. **Code:** read it once in the service.

   ```java
   @Service
   public class TransferService {
       private final BigDecimal dailyLimit;

       public TransferService(@Value("${bank.transfer.daily-limit}") BigDecimal dailyLimit) {
           this.dailyLimit = dailyLimit;
       }
   }
   ```

5. **Run with the dev profile:** `./mvnw spring-boot:run -Dspring-boot.run.profiles=dev` (or `./gradlew bootRun --args='--spring.profiles.active=dev'`). The limit is 1000. In prod, it is 50000.

## 7. Common beginner mistakes

- **App settings in `gradle.properties`.** Spring never reads it; put them in `application.yml`.
- **Both `application.properties` and `application.yml`** in one project, then wondering which value wins.
- **Tabs or wrong indentation in YAML.** YAML needs spaces, and one wrong space moves a setting under the wrong parent.
- **`application.yml` outside `src/main/resources`.** It is not on the classpath, so it is ignored.
- **Committing `target/`, `build/`, or `.env`.** Add them to `.gitignore`.
- **Real passwords in `application.yml`.** Use `${DB_PASSWORD}` and set the value as an environment variable.
- **Editing a Flyway script that already ran.** Flyway notices the change and fails. Add a new `V2__...sql` instead.

## 8. Interview corner

### Q1. What is the difference between `application.properties` and `application.yml`?
- **What it is:** Two formats for the same Spring Boot settings file: flat `key=value` lines versus nested YAML.
- **The goal:** Keep app settings outside the code so they can change per environment without a rebuild.
- **Banking example:** `bank.transfer.daily-limit=50000` in `.properties` is the same as `bank:` > `transfer:` > `daily-limit: 50000` in `.yml`.

### Q2. What is `gradle.properties` for, and how is it different from `application.yml`?
- **What it is:** `gradle.properties` configures Gradle (the build); `application.yml` configures the running app.
- **The goal:** Keep build settings and app settings apart, so each is read by the right tool.
- **Banking example:** Gradle's memory goes in `gradle.properties`; the accounts database URL goes in `application.yml`.

### Q3. What are profile files like `application-prod.yml`?
- **What it is:** Extra settings files that override the main file when that profile is active.
- **The goal:** One build that behaves correctly in dev, test, and prod.
- **Banking example:** Dev uses a local PostgreSQL and a 1000 transfer limit; prod uses the real database and 50000.

### Q4. Which files should not be committed?
- **What it is:** Generated folders (`target/`, `build/`, `.gradle/`), editor settings, and anything with secrets (`.env`).
- **The goal:** A clean repository with no secrets and no files that tools rebuild anyway.
- **Banking example:** The bank's `.gitignore` lists `target/` and `.env`, so database passwords never reach GitLab.

### Say it in about 30 seconds: "Walk me through a Spring Boot project's files."

"The build file, pom.xml for Maven or build.gradle for Gradle, lists our libraries and the Java version, and the wrapper scripts pin the build tool version. Our code is in src/main/java and our tests in src/test/java. Runtime settings live in application.yml in src/main/resources, with profile files like application-prod.yml for each environment, and Flyway scripts in db/migration for the database. Around that we have .gitignore, a Dockerfile, compose.yaml for local PostgreSQL, and .gitlab-ci.yml for the pipeline. target or build is generated and never committed, and secrets stay in environment variables, not in files."

## 9. Quick recap

- Ask **who reads it** to understand any file: the build tool, Spring Boot, Git, Docker, or CI.
- Build files (`pom.xml`, `build.gradle`, `gradle.properties`) say **how the app is built**.
- `application.properties` / `application.yml` say **how the app behaves**. Same job, two formats; pick one.
- Profile files (`application-dev.yml`) override settings per environment.
- Wrapper files pin the build tool version; commit them.
- `target/`, `build/`, `.gradle/`, and `.env` are never committed.
