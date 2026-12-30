---
id: todo-02-application-yml
title: application.yml
track: 01-todo-app
order: 2
---

## Task

Write src/main/resources/application.yml for a local PostgreSQL database named todo. Take the password from the DB_PASSWORD environment variable, let Hibernate update the schema, turn off open-in-view, and log the SQL.

## Hint

spring.datasource with url, username and a ${...} password; spring.jpa with hibernate.ddl-auto, open-in-view and show-sql.

## Answer

```yaml
spring:
  application:
    name: todo
  datasource:
    url: jdbc:postgresql://localhost:5432/todo
    username: todo
    password: ${DB_PASSWORD}
  jpa:
    hibernate:
      ddl-auto: update
    open-in-view: false
    show-sql: true
```

## Blanks

- `datasource`
- `jdbc:postgresql://localhost:5432/todo`
- `${DB_PASSWORD}`
- `ddl-auto`
- `open-in-view`
- `show-sql`
