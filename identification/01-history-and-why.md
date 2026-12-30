# Part 1 · History and why

Identification items for [learning/01-history-and-why](../learning/01-history-and-why). Format: see [README.md](README.md).

## ejb

- lesson: 1.1
- answer: `EJB`
- aliases: `Enterprise JavaBeans`
- v1: The heavy J2EE component model from before Spring: a business class that lived inside an application server and needed several interfaces plus XML descriptors to get transactions and security. (short acronym)
- v2: A banking system from 2002 has a TransferBean with a home interface, a remote interface and an XML deployment descriptor, and it can only be tested inside the server. What kind of component is it? (short acronym)
- explanation: EJB 2 was the pain Spring was built to remove: lots of ceremony, slow to test, and tied to the server.

## pojo

- lesson: 1.2
- answer: `POJO`
- aliases: `Plain Old Java Object`
- v1: A normal Java class that doesn't extend or implement any framework-specific type: just fields, a constructor and methods. (four-letter acronym)
- v2: Spring's first big idea was that your TransferService should be an ordinary class you can create with new in a unit test, with no server interfaces. What do people call that kind of class? (four-letter acronym)
- explanation: Keeping business classes plain makes them easy to test and reuse; Spring works around them instead of inside them.

## starter

- lesson: 1.3
- answer: `starter`
- aliases: `Spring Boot starter`, `starter dependency`
- v1: One Spring Boot dependency that pulls in a whole, tested set of libraries for one job, so you don't pick ten libraries and their versions yourself.
- v2: You add a single dependency to the pom and get Spring MVC, Jackson and an embedded Tomcat, all at versions that work together. What is that kind of Boot dependency called?
- explanation: Starters replace hand-picked library lists; Boot's dependency management keeps their versions matched.

## embedded-server

- lesson: 1.3
- answer: `embedded server`
- aliases: `embedded Tomcat`, `embedded web server`
- v1: A web server (Tomcat by default) that runs as a library inside your application, instead of your application being deployed into it. (two words)
- v2: Your banking API starts with java -jar and serves HTTP on port 8080 with no separately installed Tomcat. Which Spring Boot idea makes that possible? (two words)
- explanation: The server ships inside one executable jar, so the same artifact runs the same way on a laptop, a VM or a container.

## jakarta-ee

- lesson: 1.4
- answer: `Jakarta EE`
- aliases: `jakarta`, `jakarta.*`
- v1: The new name and home of Java EE after it moved to the Eclipse Foundation; since Spring Boot 3 its package names replace the old javax.* ones. (two words)
- v2: After upgrading to Spring Boot 3, import javax.persistence.Entity no longer compiles. Which platform's packages must the import use now? (two words)
- explanation: Since Boot 3 every persistence, validation and servlet import starts with jakarta.*; mixing in javax.* is a classic upgrade bug.
