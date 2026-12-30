---
id: todo-05-created-updated-times
title: Created and updated times
track: 01-todo-app
order: 5
---

## Task

Add createdAt and updatedAt to Todo. Hibernate sets createdAt once when the row is inserted and updatedAt on every update, and createdAt can never change after the insert.

## Hint

Hibernate's creation and update timestamp annotations on java.time.Instant fields, plus updatable = false on the created column.

## Answer

```java
@CreationTimestamp
@Column(nullable = false, updatable = false)
private Instant createdAt;

@UpdateTimestamp
@Column(nullable = false)
private Instant updatedAt;
```

## Blanks

- `@CreationTimestamp`
- `updatable = false`
- `@UpdateTimestamp`
- `Instant`
