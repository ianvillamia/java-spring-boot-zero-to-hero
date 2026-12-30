# E.1 Build tools and config files

> Builds on: [1.3 Spring Boot arrives in 2014](../01-history-and-why/03-spring-boot-arrives-2014.md), where you first saw a `pom.xml`, and [2.6 Profiles and configuration](../02-spring-core/06-profiles-and-configuration.md), which covers Spring settings in depth. This extra lesson steps back and answers two beginner questions: what Maven and Gradle are and how they differ, and why `pom.xml`, `build.gradle`, `gradle.properties`, and `application.properties` are four different kinds of file.

## Contents

- [1. What it is](#1-what-it-is)
- [2. Why it matters](#2-why-it-matters)
- [3. Part 1: Maven vs Gradle](#3-part-1-maven-vs-gradle)
- [4. Part 2: Build files vs application.properties](#4-part-2-build-files-vs-applicationproperties)
- [5. Banking example](#5-banking-example)
- [6. Common beginner mistakes](#6-common-beginner-mistakes)
- [7. Interview corner](#7-interview-corner)
- [8. Quick recap](#8-quick-recap)

## 1. What it is

A Spring Boot project has two kinds of settings files, and they do very different jobs:

- A **build file** (`pom.xml` for Maven, `build.gradle` for Gradle) tells a **build tool** how to turn your source code into a runnable `.jar`. It is used while you **build**.
- A **Spring settings file** (`application.properties` or `application.yml`) tells your app how to behave. It is read when the app **starts and runs**.

A **build tool** is a program that does the boring, repeatable work around your code:

1. **Downloads libraries.** Your app uses code written by others (Spring, Jackson, the PostgreSQL driver). These libraries are called **dependencies**. The build tool fetches them from the internet for you.
2. **Compiles** your `.java` files into `.class` files the JVM can run.
3. **Runs the tests.** If any test fails, the build stops.
4. **Packages** everything into one `.jar` file (a zip of Java classes) that you can run with `java -jar`.

The two build tools you'll meet in Java are **Maven** and **Gradle**. This course uses Maven (`./mvnw test` in Part 9), but many projects use Gradle, so you should be able to read both.

## 2. Why it matters

- **You can't run a real project without one.** Nobody compiles a Spring Boot app with `javac` by hand: it needs well over a hundred library jars in the right versions.
- **Every developer and the CI server get the same result.** **CI** (continuous integration) is the server that builds and tests every change. The build file is the single list of what the app needs, so the build behaves the same everywhere.
- **Mixing up the files causes real bugs.** A database URL placed in `gradle.properties` is never seen by Spring. A dependency written in `application.properties` is never downloaded. Knowing which file does which job saves hours.
- **It comes up in interviews.** "Maven or Gradle?" and "Where do Spring Boot settings go?" are common warm-up questions.

## 3. Part 1: Maven vs Gradle

### 3.1 A short history: each tool fixed the last one's problems

Every build tool was made because the one before it caused pain. Read it as a chain: **problem → fix → new problem → next fix**.

| Year | Tool | What it brought |
|---|---|---|
| 1990s | **Make / scripts** | Builds were shell scripts or Unix `make` files that ran `javac` by hand. |
| 2000 | **Ant** | The first popular Java build tool. You wrote every step by hand in `build.xml`. |
| 2004 | **Maven** | Fixed rules, a standard folder layout, and automatic library downloads from **Maven Central**. |
| 2012 | **Gradle** | Kept Maven's rules, but used a **script** instead of XML, and made builds much faster. |

#### Step 1: Before Ant (1990s): scripts and `make`

**The problems:**

- **Scripts only worked on one kind of computer.** A Unix shell script didn't run on Windows, and the other way around.
- **`make` was built for C programs, not Java.** It was fussy (a space instead of a tab broke the file) and didn't understand Java's packages and folders.
- **Every project wrote its own build from zero.**

#### Step 2: Ant (2000) fixed that

**How Ant fixed it:**

- **Works on any computer.** Ant is written in Java, so the same `build.xml` runs on Windows, Mac, and Linux.
- **Ready-made Java steps.** It came with "tasks" like `javac` (compile), `copy`, `jar`, and `junit` (run tests).

**But Ant brought new problems:**

- **You still wrote every step by hand.** "Compile this folder, copy these files, make the jar." Big projects ended up with very long `build.xml` files.
- **No standard folder layout.** One project kept code in `src/`, another in `source/java/`. Each new project meant learning a new build.
- **No library downloads.** You downloaded jars yourself, put them in a `lib/` folder, and committed them to the repository. Nobody was sure which version was in there, and the repository got huge.
- **Copy-paste builds.** Teams copied `build.xml` from project to project, mistakes included.

#### Step 3: Maven (2004) fixed that

**How Maven fixed it:**

- **A standard folder layout** for every project: `src/main/java`, `src/test/java`, `src/main/resources`. Open any Maven project and you already know where things are.
- **Fixed rules instead of hand-written steps.** Maven already knows how to build a Java project. You just describe *what* the project is in `pom.xml`, not *how* to build it. This idea is called **convention over configuration**: follow the standard and you write almost nothing.
- **A fixed order of build steps** (the **lifecycle**): compile → test → package → install → deploy. `mvn package` runs everything up to packaging, in order, every time.
- **Automatic library downloads.** You write the library's name and version, and Maven downloads it from **Maven Central**, plus the libraries *that* library needs (**transitive dependencies**). No more `lib/` folders in Git.

**But Maven brought new problems:**

- **Long XML.** Adding one library takes about 5 lines of XML. A big `pom.xml` runs to hundreds of lines.
- **Hard to do anything unusual.** Maven's fixed rules are great until you need a custom step. Then you have to find or write a plugin, which is much harder than writing a few lines.
- **Slow on big projects.** Maven redoes most of the work on every build, even when you changed only one file. Large multi-module projects could take many minutes.
- **Surprise library versions.** When two libraries need different versions of the same library, Maven picks the one "nearest" in the tree (see E.2), which sometimes isn't the one you expected.

#### Step 4: Gradle (2012) fixed that

**How Gradle fixed it:**

- **Short scripts instead of XML.** Adding a library is one line: `implementation 'org.postgresql:postgresql'`. Written in Groovy (`build.gradle`) or Kotlin (`build.gradle.kts`).
- **Custom steps are easy.** It's a script, so a custom task is just a few lines of code. No plugin needed.
- **Much faster builds:**
  - **Incremental builds:** Gradle skips any step whose inputs didn't change.
  - **Build cache:** it reuses results from earlier builds, even from other machines.
  - **The Gradle daemon:** Gradle stays running in the background, so the next build starts quickly.
- **Kept what Maven got right.** The same folder layout, the same Maven Central, and the same library names. Moving from Maven to Gradle doesn't mean moving your code.

**And Gradle's own trade-offs (why Maven didn't disappear):**

- **Harder to learn.** A script can do anything, so two Gradle projects can look very different. Maven projects all look alike.
- **Builds can get "too clever".** Teams sometimes write so much custom script that nobody understands the build anymore.
- **Upgrades can break things.** New Gradle versions sometimes remove old features, so builds need small fixes when you upgrade.

#### The whole chain at a glance

| Problem | Fixed by |
|---|---|
| Scripts only worked on one kind of computer | **Ant** (runs anywhere Java runs) |
| Every build step written by hand | **Maven** (fixed rules and lifecycle) |
| Every project laid out differently | **Maven** (standard folder layout) |
| Jars downloaded by hand and committed to Git | **Maven** (automatic downloads from Maven Central) |
| Long, rigid XML | **Gradle** (short scripts) |
| Custom steps need a plugin | **Gradle** (just write a task) |
| Slow full rebuilds | **Gradle** (incremental builds, cache, daemon) |

**Easy way to remember:** Ant gave us **"runs anywhere"**, Maven gave us **"same rules everywhere"**, and Gradle gave us **"flexible and fast"**.

**Maven Central** is the big public online store of Java libraries. When your build file says "I need Jackson version X", the tool downloads it from Maven Central and keeps a copy on your machine (`~/.m2/repository` for Maven, `~/.gradle/caches` for Gradle) so it only downloads once.

In 2013 Google chose Gradle as the build tool for Android, which made Gradle very widely known.

**Why are both still used?** Changing the build tool of a working project costs time and brings risk, and gives the business nothing new. So projects usually stay on the tool they started with. Banks and other large companies have many years of Maven projects, shared Maven setups, and teams that know Maven well. Newer projects and Android apps often use Gradle.

### 3.2 Maven

Maven's build file is **`pom.xml`** (POM stands for Project Object Model) in the project's root folder. It's written in **XML**, a text format made of `<tags>`. A shortened version for the banking app:

```xml
<project>
    <modelVersion>4.0.0</modelVersion>

    <parent>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-parent</artifactId>
        <version><!-- the Boot 4 version you use --></version>
    </parent>

    <groupId>com.example</groupId>
    <artifactId>bank-app</artifactId>
    <version>0.0.1-SNAPSHOT</version>

    <properties>
        <java.version>21</java.version>
    </properties>

    <dependencies>
        <!-- libraries go here, see 3.5 -->
    </dependencies>

    <build>
        <plugins>
            <plugin>
                <groupId>org.springframework.boot</groupId>
                <artifactId>spring-boot-maven-plugin</artifactId>
            </plugin>
        </plugins>
    </build>
</project>
```

- `groupId`, `artifactId`, and `version` together name a project or library. They are called its **coordinates**.
- The **parent** brings Spring Boot's list of tested library versions (lesson 1.3), so you rarely write version numbers yourself.
- The **plugin** adds Spring Boot's extra jobs, such as building the runnable jar and `spring-boot:run`.

**The lifecycle.** Maven always runs its build steps, called **phases**, in the same fixed order. The main ones:

| Phase | What it does |
|---|---|
| `validate` | Checks the project is set up correctly |
| `compile` | Turns `src/main/java` into `.class` files |
| `test` | Runs the unit tests in `src/test/java` |
| `package` | Builds the `.jar` in the `target/` folder |
| `verify` | Runs extra checks, such as integration tests |
| `install` | Copies the jar into your local repository (`~/.m2/repository`) so other projects on your machine can use it |
| `deploy` | Uploads the jar to a shared company repository. It does **not** deploy the app to a server. |

The key rule: **running a phase runs every phase before it.** `mvn package` runs validate, compile, test, and then package.

**Common commands:**

| Command | What it does |
|---|---|
| `mvn clean install` | Deletes the `target/` folder (`clean`), then runs every phase up to `install` |
| `mvn spring-boot:run` | Compiles and starts the app. `spring-boot:run` is a **goal** (one job of a plugin), not a phase |
| `mvn test` | Compiles and runs the tests only |

### 3.3 Gradle

Gradle's build file is a **script**, written in one of two languages:

- **`build.gradle`**: written in **Groovy**, a scripting language that runs on the JVM.
- **`build.gradle.kts`**: written in **Kotlin**, another JVM language. The IDE can check it and auto-complete it better.

Both do the same job. The Groovy version for the banking app:

```groovy
plugins {
    id 'java'
    id 'org.springframework.boot' version '...'          // the Boot 4 version you use
    id 'io.spring.dependency-management' version '...'
}

group = 'com.example'
version = '0.0.1-SNAPSHOT'

java {
    toolchain {
        languageVersion = JavaLanguageVersion.of(21)
    }
}

repositories {
    mavenCentral()
}

dependencies {
    // libraries go here, see 3.5
}
```

Notice `mavenCentral()`: Gradle downloads from the same Maven Central as Maven.

Two more files sit next to it:

- **`settings.gradle`** (or `settings.gradle.kts`): names the project and lists its modules, if it has several.

  ```groovy
  rootProject.name = 'bank-app'
  ```

- **`gradle.properties`** (optional): settings **for Gradle itself**, such as how much memory the build may use, or version numbers shared across the build script. It is **not** for app settings like the server port or the database URL.

  ```properties
  org.gradle.jvmargs=-Xmx2g
  org.gradle.caching=true
  ```

  `org.gradle.jvmargs` gives the JVM that runs Gradle up to 2 GB of memory. `org.gradle.caching` turns on the build cache.

Instead of phases, Gradle has **tasks**: named jobs such as `compileJava`, `test`, and `bootJar`. Tasks depend on each other, and Gradle skips any task whose inputs haven't changed (you'll see `UP-TO-DATE` in the output). Gradle also keeps a background process, the **daemon**, running between builds, so the next build starts faster.

**Common commands:**

| Command | What it does |
|---|---|
| `./gradlew build` | Compiles, runs the tests, and builds the jar in `build/libs/` |
| `./gradlew bootRun` | Compiles and starts the app |
| `./gradlew test` | Compiles and runs the tests only |

### 3.4 The wrappers: mvnw and gradlew

If every developer installs their own copy of Maven or Gradle, they end up with different versions, and a build that works on one laptop fails on another. A **wrapper** fixes this. It's a small script stored in the project:

| | Maven | Gradle |
|---|---|---|
| Script (Mac/Linux) | `mvnw` | `gradlew` |
| Script (Windows) | `mvnw.cmd` | `gradlew.bat` |
| Pinned version lives in | `.mvn/wrapper/maven-wrapper.properties` | `gradle/wrapper/gradle-wrapper.properties` |

What happens when you run `./mvnw test`:

1. The script reads the pinned version from the properties file.
2. If that version isn't on your machine yet, it downloads it once.
3. It runs `test` with exactly that version.

So `./mvnw test` is the same as `mvn test`, but with the project's chosen Maven version, and nobody has to install Maven first. That's why this course writes `./mvnw`. Commit the wrapper files to Git, and use the wrapper both locally and in CI.

### 3.5 Side by side: adding one library

Adding the Spring web starter to **`pom.xml`**:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-web</artifactId>
</dependency>
```

The same in **`build.gradle`** (Groovy):

```groovy
implementation 'org.springframework.boot:spring-boot-starter-web'
```

And in **`build.gradle.kts`** (Kotlin):

```kotlin
implementation("org.springframework.boot:spring-boot-starter-web")
```

- Gradle writes the coordinates on one line as `groupId:artifactId`.
- `implementation` means "needed to compile and run the app". For test-only libraries Gradle uses `testImplementation`; Maven adds `<scope>test</scope>` for the same idea.
- No version in either: Spring Boot's parent (Maven) or plugin (Gradle) picks it.
- In Spring Boot 4 this starter is renamed `spring-boot-starter-webmvc` (lesson 1.3). You'll still see `spring-boot-starter-web` in most existing projects.

### 3.6 Comparison

| | Maven | Gradle |
|---|---|---|
| Build file | `pom.xml` | `build.gradle` or `build.gradle.kts`, plus `settings.gradle` |
| Language | XML | Groovy or Kotlin script |
| Speed | Fine for most projects; tends to redo more work each build | Usually faster on big projects, thanks to incremental builds, the build cache, and the daemon |
| Flexibility | Fixed lifecycle; custom steps need a plugin | Very flexible; you can write custom tasks in the script |
| Learning curve | Easy to read; every Maven project has the same shape | Easy for simple builds; complex scripts can be hard to follow |
| Where it is common | Banks, large companies, many Spring projects | Android, many newer projects, very large multi-module builds |

### 3.7 Easy way to remember

- **Maven = fill-in-the-form.** The steps are fixed. You fill in the blanks (name, Java version, dependencies) and Maven does the rest the same way every time.
- **Gradle = script.** You write a short program that describes the build. More freedom and more speed, but also more ways to make it complicated.

## 4. Part 2: Build files vs application.properties

### 4.1 What application.properties is

`application.properties` (or `application.yml`) is Spring Boot's **runtime configuration**: settings your app reads when it **starts**, not when it's built.

- It lives in **`src/main/resources`**.
- It is the **same file in Maven and Gradle projects**. The build tool only copies it into the jar; it never reads the settings inside it.
- Each line is a **property**: a name and a value.

The two formats mean the same thing. `.properties` uses one line per setting:

```properties
bank.transfer.daily-limit=50000.00
```

`.yml` (**YAML**) uses indentation to group settings:

```yaml
bank:
  transfer:
    daily-limit: 50000.00
```

This course uses `application.yml` elsewhere; this lesson uses `.properties` because it's shorter to show. Pick one per project, not both.

### 4.2 What goes in it

```properties
# Which port the app listens on (8080 is the default)
server.port=8080

# Which database to connect to, and as which user
spring.datasource.url=jdbc:postgresql://localhost:5432/bank
spring.datasource.username=bank_app

# How much detail to log for the bank's own code
logging.level.com.example.bank=DEBUG

# The bank's own business setting
bank.transfer.daily-limit=50000.00
```

The first lines are settings Spring Boot already knows. The last one is a **custom property**: the bank invented the name, and its own code reads it. Two ways to read it (lesson [2.6](../02-spring-core/06-profiles-and-configuration.md) has the details):

**`@Value`** reads one property into one constructor parameter or field:

```java
public TransferService(AccountRepository accountRepository,
                       @Value("${bank.transfer.daily-limit}") BigDecimal dailyLimit) { ... }
```

**`@ConfigurationProperties`** reads a whole group of properties with the same prefix into one object:

```java
@ConfigurationProperties(prefix = "bank.transfer")
public record TransferProperties(BigDecimal dailyLimit) {
}
```

Spring matches `daily-limit` in the file to `dailyLimit` in Java and converts the text `"50000.00"` to a `BigDecimal`. The main class's `@ConfigurationPropertiesScan` (lesson [2.6](../02-spring-core/06-profiles-and-configuration.md)) registers the record as a bean. Prefer this once you have more than one or two settings.

### 4.3 Profiles: different settings per environment

A **profile** is a named set of settings, such as `dev` (your laptop) or `prod` (the real servers). Spring loads a profile's file **on top of** the main file:

```
src/main/resources/
├── application.properties         ← always loaded: shared settings
├── application-dev.properties     ← loaded only when "dev" is active
└── application-prod.properties    ← loaded only when "prod" is active
```

Only the keys in the profile file are replaced; everything else comes from the main file.

You turn a profile on with the property `spring.profiles.active`:

- On a server, as an environment variable: `SPRING_PROFILES_ACTIVE=prod`
- On the command line: `java -jar bank-app.jar --spring.profiles.active=prod`
- Through the build tool, while developing:
  - `./mvnw spring-boot:run -Dspring-boot.run.profiles=dev`
  - `./gradlew bootRun --args='--spring.profiles.active=dev'`

The build tool only passes the profile name on to the app. The same jar works with any profile.

### 4.4 Never put real passwords in these files

`application.properties` goes into Git and into the jar, so anyone who can read either can read the file. Use a **placeholder** instead:

```properties
spring.datasource.password=${DB_PASSWORD}
```

`${DB_PASSWORD}` means "put the value of `DB_PASSWORD` here". At startup Spring looks it up, usually in an **environment variable** (a named value the operating system gives to a running program). The real password is set on the server, never written in the project. If it's missing, the app fails at startup with a clear error.

### 4.5 Which file does what

| File | Used by | Answers the question | Example contents | Read when |
|---|---|---|---|---|
| `pom.xml` / `build.gradle` | Maven / Gradle | How is the app **built**? | Dependencies, Java version, plugins | You build |
| `gradle.properties` | Gradle only | How should the **build tool** run? | `org.gradle.jvmargs`, shared version numbers | You build |
| `application.properties` / `.yml` | Spring Boot | How does the app **behave** when it runs? | `server.port`, `spring.datasource.url`, `logging.level`, `bank.*` | The app starts |

Maven has no `gradle.properties`. Its build settings go in the `<properties>` section of `pom.xml` (like `java.version` in 3.2).

### 4.6 Easy way to remember

- The **build file is the recipe for building the car**: which parts to order and how to put them together.
- **`application.properties` is the driver's settings** once the car runs: seat position, radio station, speed limit warning.

Changing the radio station doesn't need a new car. In the same way, changing `bank.transfer.daily-limit` doesn't need a new build: you can override it on the server with an environment variable.

## 5. Banking example

The same banking app, set up with each tool. Only the build files differ; `src/` is identical.

**With Maven:**

```
bank-app/
├── pom.xml                          ← how to build (Maven)
├── mvnw, mvnw.cmd, .mvn/            ← Maven wrapper
└── src/
    ├── main/
    │   ├── java/com/example/bank/   ← your code
    │   └── resources/
    │       ├── application.properties
    │       ├── application-dev.properties
    │       └── application-prod.properties
    └── test/java/com/example/bank/  ← your tests
```

**With Gradle:**

```
bank-app/
├── build.gradle                     ← how to build (Gradle)
├── settings.gradle                  ← project name and modules
├── gradle.properties                ← settings for Gradle itself
├── gradlew, gradlew.bat, gradle/    ← Gradle wrapper
└── src/                             ← exactly the same as above
```

**From code to running app, step by step:**

1. Build and test: `./mvnw clean package` (jar in `target/`) or `./gradlew build` (jar in `build/libs/`). The build tool reads `pom.xml` or `build.gradle`, downloads the dependencies, compiles, runs the tests, and copies `application*.properties` into the jar.
2. On the production server, the operations team sets the environment variables `SPRING_PROFILES_ACTIVE=prod` and `DB_PASSWORD` (the real value is stored on the server only).
3. Start the app: `java -jar bank-app.jar`. No build tool is involved anymore.
4. Spring reads `application.properties`, then `application-prod.properties` on top, fills `${DB_PASSWORD}` from the environment, and binds `bank.transfer.daily-limit` into `TransferProperties`.
5. `TransferService` checks each transfer against `dailyLimit`.

## 6. Common beginner mistakes

- **Putting app settings in `gradle.properties`.** `server.port=9090` or a database URL there is ignored by Spring, because only Gradle reads that file. App settings go in `application.properties`.
- **YAML indentation errors.** YAML uses spaces to show structure, and tabs aren't allowed. One wrong indent moves a setting under the wrong parent, and Spring silently ignores it or fails to start.
- **The settings file in the wrong folder.** It must be in `src/main/resources`, not the project root or `src/main/java`. A typo in the name, like `application-production.properties` when the profile is `prod`, also means the file is never loaded.
- **Real passwords in `application.properties`.** They end up in Git and in the jar. Use `${DB_PASSWORD}` and set the value on the server.
- **Running `mvn` or `gradle` instead of the wrapper.** Your installed version may differ from the project's. Use `./mvnw` or `./gradlew`.
- **Thinking `mvn deploy` puts the app on a server.** It uploads the jar to a shared library repository. Running the app on a server is a separate step.

## 7. Interview corner

### Q1. What does a build tool do?
- **What it is:** A program that downloads a project's libraries (dependencies), compiles the code, runs the tests, and packages a jar, all from one command.
- **The goal:** Every developer and the CI server build the app the same way, with the same library versions.
- **Banking example:** `./mvnw clean package` downloads Spring and the PostgreSQL driver, compiles the bank's code, runs `TransferServiceTest`, and produces `bank-app.jar`.

### Q2. What is the difference between Maven and Gradle?
- **What it is:** Both are Java build tools that use the same folder layout and Maven Central. Maven uses an XML file (`pom.xml`) with a fixed lifecycle. Gradle uses a Groovy or Kotlin script (`build.gradle`) with tasks, incremental builds, and caching.
- **The goal:** Maven gives predictable builds that look the same in every project; Gradle gives more flexibility and faster builds on large projects.
- **Banking example:** A bank's core payment services are often on Maven because the teams and shared setups already use it; a newer internal mobile app might use Gradle, as Android does.

### Q3. What is the Maven lifecycle?
- **What it is:** A fixed order of phases: validate, compile, test, package, verify, install, deploy. Running one phase runs every phase before it.
- **The goal:** The same command does the same steps in every Maven project, so nobody has to learn a custom build.
- **Banking example:** `mvn package` on the banking app always compiles and runs the tests before building the jar, so a failing transfer test stops a broken jar from being built.

### Q4. What are `mvnw` and `gradlew`?
- **What it is:** Wrapper scripts stored in the project. They download and run the exact Maven or Gradle version the project pins.
- **The goal:** No "works on my machine" problems caused by different tool versions, and no need to install the tool first.
- **Banking example:** A new developer clones `bank-app` and runs `./mvnw test` straight away; the CI server runs the same command with the same Maven version.

### Q5. What is `application.properties`, and how is it different from `pom.xml` or `build.gradle`?
- **What it is:** Spring Boot's runtime configuration in `src/main/resources`. The build file says how the app is built; `application.properties` says how it behaves when it runs.
- **The goal:** Change the app's behavior (ports, database, limits) without changing its build.
- **Banking example:** Adding the PostgreSQL driver goes in `pom.xml`; the database URL and `bank.transfer.daily-limit` go in `application.properties`.

### Q6. What is `gradle.properties` for?
- **What it is:** An optional file with settings for Gradle itself, such as the build's memory (`org.gradle.jvmargs`), the build cache, or shared version numbers.
- **The goal:** Tune and configure the build without cluttering the build script.
- **Banking example:** The bank sets `org.gradle.jvmargs=-Xmx2g` so a large multi-module build doesn't run out of memory. The database URL never goes here, because Spring doesn't read this file.

### Q7. How do you use different settings in dev and prod?
- **What it is:** Spring profiles. Put shared settings in `application.properties` and differences in `application-dev.properties` and `application-prod.properties`, then activate one with `spring.profiles.active`.
- **The goal:** One jar runs in every environment; only the active profile changes.
- **Banking example:** The production server sets `SPRING_PROFILES_ACTIVE=prod`, so the app uses the production database URL from `application-prod.properties`.

### Q8. How do you keep database passwords out of these files?
- **What it is:** Write a placeholder such as `spring.datasource.password=${DB_PASSWORD}` and give the real value through an environment variable or a secret store at runtime.
- **The goal:** No secret ever ends up in Git or inside the jar.
- **Banking example:** The bank's `application.properties` is safe to commit; only the production server knows the value of `DB_PASSWORD`.

### Say it in about 30 seconds: "Maven vs Gradle?"

> "Both are Java build tools. They download the libraries, compile the code, run the tests, and package the jar, and both use Maven Central. Maven uses an XML file, `pom.xml`, with a fixed lifecycle, so every Maven project looks the same and is easy to read. Gradle uses a Groovy or Kotlin script and is usually faster on big projects, because it skips work that hasn't changed and caches results. Banks use a lot of Maven, so I'd follow what the team already uses, and always run it through the wrapper, `mvnw` or `gradlew`."

### Say it in about 30 seconds: "Where do Spring Boot settings go?"

> "In `application.properties` or `application.yml`, under `src/main/resources`. That's runtime configuration: the server port, the database URL, log levels, and our own settings, like a daily transfer limit read with `@ConfigurationProperties`. It's not the build file: `pom.xml` or `build.gradle` only describe how the app is built. For different environments I use profiles, like `application-prod.properties`, turned on with `SPRING_PROFILES_ACTIVE`. Passwords never go in the file: I write `${DB_PASSWORD}` and the server provides the real value."

## 8. Quick recap

- A build tool downloads dependencies, compiles, runs tests, and packages a jar. Ant (2000) was hand-written steps, Maven (2004) brought fixed rules and Maven Central, Gradle (2012) brought scripts and speed.
- Maven: `pom.xml`, XML, a fixed lifecycle; `mvn clean install`, `mvn spring-boot:run`, `mvn test`.
- Gradle: `build.gradle` or `build.gradle.kts`, `settings.gradle`, optional `gradle.properties` for build settings only; `./gradlew build`, `./gradlew bootRun`, `./gradlew test`.
- Always use the wrappers, `mvnw` and `gradlew`, so everyone runs the same tool version.
- `application.properties` / `.yml` in `src/main/resources` controls how the app behaves at runtime, in both Maven and Gradle projects. Use profiles for per-environment settings and `${...}` placeholders for secrets.
- Build file = the recipe for building the car. `application.properties` = the driver's settings once it runs.
