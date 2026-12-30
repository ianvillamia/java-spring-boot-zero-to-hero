# 1.3 Spring Boot arrives in 2014

> Builds on: [1.2 Spring arrives in 2003](02-spring-arrives-2003.md) — Spring made the code simple; Spring Boot made the setup simple.

## 1. What it is

**Spring Boot** is a project built on top of the Spring Framework that makes it fast to create and run a Spring application. Spring Boot 1.0 was released in April 2014.

Spring Boot does not replace Spring. Your `AccountService` is still a plain class, and dependency injection still works the same way. What Boot adds is a smart, ready-to-go **setup**. It is built on three big ideas:

1. **Starters**: one dependency that pulls in a whole, tested set of libraries for a job (like "build a web API").
2. **Auto-configuration**: Boot looks at what is on your project and configures sensible defaults for you.
3. **Embedded server**: the web server lives *inside* your app, so you run the app with `java -jar` instead of deploying it to a separate server.

A **dependency** here means a library your project uses, which your build tool downloads for you. A **build tool** such as Maven or Gradle compiles your code, downloads libraries, and packages the app. This course uses Maven.

## 2. Why it matters

By 2013, Spring had made the code clean, but starting a new Spring project was still slow and error-prone. For our banking app, just getting to "a web endpoint that returns an account" meant:

- picking a dozen library versions that work together,
- writing configuration for the web layer, the database connection, JSON, and transactions,
- writing a `web.xml` file,
- packaging a WAR file and deploying it to an external Tomcat server.

None of that is about banking. Spring Boot removes almost all of it, so the first thing you write is the bank, not the plumbing.

## 3. How it works

### What setup looked like before Boot

To build a web app with plain Spring, a team typically did these steps by hand:

1. **Choose library versions.** Spring Web, Spring ORM, Hibernate, a JSON library, a logging library, a connection pool, the database driver. Each had its own version. If two libraries wanted different versions of a third library, the app could fail with strange errors at runtime. People called this "dependency hell".
2. **Write `web.xml`.** This file told the servlet container to start Spring's `DispatcherServlet`, the class that receives every web request and sends it to the right controller. A **servlet container** is a program like Tomcat that runs Java web apps.
3. **Write Spring configuration.** Define beans for the database connection pool, the JPA setup, the transaction manager, JSON conversion, and more. Each of these was many lines of XML or Java config, and most projects copied it from the previous project.
4. **Package a WAR file.** A **WAR** (Web Application Archive) is a zip file with a fixed layout for web apps.
5. **Install and run a separate Tomcat**, copy the WAR into it, and start it.

Every team did nearly the same work, again and again.

### Big idea 1: starters

A **starter** is a single dependency that brings in a matched set of libraries for one purpose. Instead of picking ten libraries and their versions, you add one starter.

For a web API, you add the web starter. In Spring Boot 4 it's called `spring-boot-starter-webmvc` (older projects call it `spring-boot-starter-web`). It brings in:

- Spring MVC (for controllers),
- an embedded Tomcat,
- Jackson (for turning Java objects into JSON),
- and logging.

What about versions? Your project usually inherits from Boot's **parent** (`spring-boot-starter-parent`). The parent contains a long, tested list of compatible versions. This is called **dependency management**: Boot picks the versions, so you usually write dependencies without a version number. The Spring team has already checked that they work together.

A simplified Maven `pom.xml` snippet (the `pom.xml` is Maven's project file):

```xml
<parent>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version><!-- the Boot 4 version you use --></version>
</parent>

<dependencies>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-webmvc</artifactId>
        <!-- no version: the parent decides -->
    </dependency>
</dependencies>
```

### Big idea 2: auto-configuration

**Auto-configuration** means Boot creates the usual beans for you, based on what it finds in your project. It follows a simple rule of thumb: "if this library is present, and you haven't defined this bean yourself, create a sensible default."

Step by step, at startup:

1. Boot has a list of auto-configuration classes, one for the web layer, one for JSON, one for databases, and many more.
2. For each one, Boot checks **conditions**. For example: "Is Tomcat on the classpath?" The **classpath** is the list of all classes and libraries your app can see when it runs.
3. If a condition is true, Boot creates the beans. For example, if Jackson is present, it creates a ready-to-use JSON converter.
4. If **you** already defined that bean yourself, Boot steps back and uses yours. Your choices always win.

So if you add the web starter, Boot sees Spring MVC and Tomcat, and sets up the `DispatcherServlet`, JSON conversion, and the server. You write none of it. You'll study exactly how these decisions are made in [2.5](../02-spring-core/05-how-auto-configuration-works.md).

This idea is often called **"convention over configuration"**: the framework follows good common defaults, and you only write configuration when you want something different.

### Big idea 3: the embedded server and the executable jar

Before Boot, your app was put *into* a server. With Boot, the server is put *into* your app. An **embedded server** is a web server (Tomcat by default) that runs as a library inside your application.

This changes how you run and ship the app:

1. You build the project. Boot's Maven plugin packages everything, your code, all libraries, and Tomcat, into one **executable jar**. A **jar** is a zip file of Java classes; "executable" means you can run it directly.
2. You run it with one command:

   ```
   java -jar bank-app.jar
   ```

3. Your `main` method starts. Spring creates all beans. Embedded Tomcat starts listening on a port (8080 by default).
4. The app is ready to take requests.

One file, one command. No separate server to install, no WAR to copy. This also made it much easier to run apps in containers like Docker later on (see [8.8](../08-senior/08-docker-kubernetes-12-factor.md)).

### Externalized configuration

Boot also made settings simple. You put values in one file, `application.yml`, in `src/main/resources`. **YAML** is a text format that uses indentation to show structure. Boot reads it at startup and applies the values. The same keys can be overridden by environment variables or command-line arguments, so one jar can run with different settings in different places. More on this in [2.6](../02-spring-core/06-profiles-and-configuration.md).

### Getting a project quickly

The Spring team also runs **Spring Initializr** at start.spring.io, a website that generates a ready-to-open Boot project. You pick the Java version, the build tool, and starters, and it gives you a zip with the `pom.xml`, the main class, and an empty `application.yml`.

## 4. Banking example

Here is the very first piece of the banking app: the main class. It lives in the base package `com.example.bank`.

```java
package com.example.bank;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class BankApplication {

    public static void main(String[] args) {
        SpringApplication.run(BankApplication.class, args);
    }
}
```

That's it. What happens when you run it, in plain steps:

1. `main` calls `SpringApplication.run(...)`.
2. Spring Boot creates the Spring container.
3. `@SpringBootApplication` tells Spring to scan the `com.example.bank` package (and everything below it) for your classes, such as `AccountService`, and to turn on auto-configuration.
4. Auto-configuration sees the web starter and sets up Spring MVC, JSON, and embedded Tomcat.
5. Tomcat starts, and the bank is ready to receive requests.

Lesson [3.2](../03-fundamentals/02-main-class-and-springbootapplication.md) looks inside `@SpringBootApplication` in detail.

And a tiny `application.yml`:

```yaml
spring:
  application:
    name: bank

server:
  port: 8080

bank:
  currency: USD
```

- `spring.application.name` gives the app a name (it shows up in logs and monitoring).
- `server.port` is the port Tomcat listens on. 8080 is already the default; it's shown here so you can see where to change it.
- `bank.currency` is our own setting. Later, in [2.6](../02-spring-core/06-profiles-and-configuration.md), we'll read it into a `BankProperties` record.

Compare the two worlds for "the bank can answer HTTP requests":

| Before Boot | With Boot |
|---|---|
| Pick and match many library versions | Add one starter; the parent picks versions |
| Write `web.xml` and web config | Auto-configured |
| Configure JSON conversion | Auto-configured |
| Build a WAR, install Tomcat, deploy | Build a jar, run `java -jar` |

## 5. Common beginner mistakes

- **Thinking Spring Boot is a different framework from Spring.** Boot is Spring with automatic setup. Everything you learn about beans and dependency injection still applies.
- **Thinking auto-configuration is magic you can't control.** It follows clear rules, and your own beans and settings always override the defaults. You can see every decision Boot made (covered in [2.5](../02-spring-core/05-how-auto-configuration-works.md)).
- **Adding version numbers to every Boot-managed dependency.** If the parent manages a library, leave the version off. Forcing your own version can break the tested combination.
- **Putting the main class in the wrong package.** `@SpringBootApplication` scans its own package and sub-packages. If `BankApplication` sits in a package below your other classes, Spring won't find them. Keep it in the base package `com.example.bank`.
- **Thinking you still need to install Tomcat.** With Boot, Tomcat is inside the jar.

## 6. Interview corner

### Q1. What is the difference between Spring and Spring Boot?

- **What it is:** Spring Framework provides the core features (container, dependency injection, web, data access). Spring Boot sits on top and provides starters, auto-configuration, and an embedded server.
- **The goal:** Let you start a production-ready app with very little setup, while keeping full control to override anything.
- **Banking example:** Plain Spring needed you to configure the web layer and JSON yourself. With Boot, adding the web starter and writing `BankApplication` is enough for `AccountController` to serve JSON.

### Q2. What is a Spring Boot starter?

- **What it is:** A single dependency that brings in a tested set of libraries for one purpose.
- **The goal:** Remove the work and risk of picking compatible library versions by hand.
- **Banking example:** `spring-boot-starter-webmvc` brings Spring MVC, embedded Tomcat, and Jackson, which is everything the bank's REST API needs to start.

### Q3. What does the embedded server change?

- **What it is:** The web server (Tomcat by default) runs inside your app instead of your app running inside a server.
- **The goal:** One self-contained executable jar that runs anywhere Java is installed, with `java -jar`.
- **Banking example:** The bank ships as `bank-app.jar`. The same file runs on a laptop, a test machine, or in a Docker container, with settings changed through `application.yml` or environment variables.

## 7. Quick recap

- Spring Boot 1.0 came out in April 2014, on top of the Spring Framework.
- Starters bring a matched set of libraries in one dependency; Boot's parent manages versions.
- Auto-configuration creates sensible default beans based on what's on the classpath, and steps back when you define your own.
- An embedded server inside an executable jar means you run the app with `java -jar`.
- Settings live in `application.yml`, and can be overridden from outside.

## 8. Next up

Boot has kept evolving since 2014. See which versions matter now and why `javax` became `jakarta`: [1.4 Where things stand today](04-where-things-stand-today.md).
