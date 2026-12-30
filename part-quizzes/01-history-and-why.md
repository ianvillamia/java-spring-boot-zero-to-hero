# Part 1 · History and why — Part Quiz

Questions for [learning/01-history-and-why](../learning/01-history-and-why). Format: see [README.md](README.md).

## pq1-jndi

- type: identification
- lesson: 1.1
- clue: The Java standard for finding objects by a string name, like a phone book the application server keeps. Pre-Spring code used it to look up things such as AccountServiceHome. (an acronym)
- answer: `JNDI`
- aliases: `Java Naming and Directory Interface`
- explanation: Looking dependencies up by name tied the code to a running server and made fakes in tests hard to swap in.

## pq1-ejb-why-hard-to-test

- type: recall
- lesson: 1.1
- question: Before Spring, why was J2EE business logic so hard to unit test?
- model_answer: The beans depended on the server's context and on JNDI lookups, which only exist inside a running
  application server. Checking even one rule, like "a withdrawal larger than the balance is refused", meant packaging
  and deploying to the server first, so feedback was slow instead of a test that finishes in milliseconds.
- key_points:
  - Beans depended on the server context and JNDI lookups
  - Testing meant packaging and deploying to a heavy server
  - Slow feedback instead of fast unit tests

## pq1-ejb

- type: identification
- lesson: 1.1
- clue: In J2EE, the kind of Java class that lived inside a special server and got transactions, security and remote access from it. Version 2.x needed a home interface, a remote interface, a bean class and XML. (an acronym)
- answer: `EJB`
- aliases: `Enterprise JavaBeans`, `Enterprise JavaBean`
- explanation: The heavy EJB 2 programming model is exactly what Spring was created to replace.

## pq1-pojo

- type: identification
- lesson: 1.2
- clue: A normal Java class that doesn't extend framework classes or implement server interfaces. Spring was built around writing business code this way. (an acronym)
- answer: `POJO`
- aliases: `Plain Old Java Object`
- explanation: Such classes stay simple, portable and testable with plain new, no server needed.

## pq1-dependency-injection

- type: identification
- lesson: 1.2
- clue: The design where a class says what it needs (for example in its constructor) and receives those objects from outside, instead of creating them or looking them up itself.
- answer: `dependency injection`
- aliases: `DI`
- explanation: It gives loose coupling: in production Spring passes the real repository, in a unit test you pass a fake.

## pq1-why-spring-code-is-testable

- type: recall
- lesson: 1.2
- question: Why could business code written the Spring way be unit tested without any server?
- model_answer: Business classes were plain Java objects that received what they needed from outside, usually through
  the constructor, instead of looking it up in the server. So a unit test creates the class with new and passes in a
  fake, with no container or server running.
- key_points:
  - Business classes are plain Java objects
  - What they need is passed in, not looked up in the server
  - A test creates the class with new and passes fakes

## pq1-config-history

- type: recall
- lesson: 1.2
- question: How did the way you configure Spring beans change from Spring 1.x to Spring 3.0?
- model_answer: Spring 1.x described beans and their wiring in XML files. Spring 2.5 added annotations and package
  scanning, and Spring 3.0 added Java configuration with @Configuration classes and @Bean methods. The direction was
  less XML and more type-safe configuration the compiler can check.
- key_points:
  - 1.x: beans described in XML
  - 2.5: annotations and package scanning
  - 3.0: Java configuration with @Configuration and @Bean

## pq1-starter

- type: identification
- lesson: 1.3
- clue: In Spring Boot, a single dependency that brings in a whole, tested set of libraries for one job, such as building a web API with Spring MVC, embedded Tomcat and Jackson.
- answer: `starter`
- aliases: `Spring Boot starter`, `starters`
- explanation: It removes the work and risk of picking compatible library versions by hand.

## pq1-what-boot-adds

- type: recall
- lesson: 1.3
- question: Spring Boot does not replace the Spring Framework. What three big ideas does it add on top of it?
- model_answer: Boot adds a smart, ready-to-go setup. Starters bring a matched set of libraries in one dependency.
  Auto-configuration creates sensible default beans based on what is on the classpath and steps back when you define
  your own. An embedded server lives inside the app, so it runs as an executable jar with java -jar.
- key_points:
  - Starters: one dependency, a matched set of libraries
  - Auto-configuration: defaults that step back for your own beans
  - Embedded server: run the app with java -jar

## pq1-mockitobean

- type: identification
- lesson: 1.4
- clue: In Spring Boot 4, the test annotation that replaces the older @MockBean for putting a Mockito fake into the Spring context.
- answer: `@MockitoBean`
- explanation: Old tutorials still show @MockBean; Boot 4 code uses this one, for example for a fake AccountService in a controller test.

## pq1-javax-to-jakarta

- type: recall
- lesson: 1.4
- question: Why did Spring Boot 3 move its enterprise imports from javax.* to a new package name?
- model_answer: Java EE moved to the Eclipse Foundation and became Jakarta EE. The javax names could not be evolved
  there, so Jakarta EE 9 renamed the enterprise packages to jakarta.*, and Spring Boot 3 adopted them. JDK packages
  like javax.sql did not change.
- key_points:
  - Java EE moved to the Eclipse Foundation as Jakarta EE
  - The javax names couldn't evolve there, so they became jakarta.*
  - JDK packages like javax.sql stayed the same

## pq1-course-stack

- type: recall
- lesson: 1.4
- question: Which versions of Spring Boot, Spring Framework and Java does this course use?
- model_answer: Spring Boot 4, the current major version (November 2025), which is built on Spring Framework 7, running
  on Java 21.
- key_points:
  - Spring Boot 4, built on Spring Framework 7
  - Java 21
