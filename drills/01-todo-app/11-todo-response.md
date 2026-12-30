---
id: todo-11-todo-response
title: TodoResponse record
track: 01-todo-app
order: 11
---

## Task

Write the response record the API returns for a todo: id, title, done, dueDate, createdAt and updatedAt.

## Hint

A plain record with Long, String, boolean, LocalDate and two Instant components.

## Answer

```java
package com.example.todo.todo;

import java.time.Instant;
import java.time.LocalDate;

public record TodoResponse(
        Long id,
        String title,
        boolean done,
        LocalDate dueDate,
        Instant createdAt,
        Instant updatedAt) {
}
```

## Blanks

- `record TodoResponse`
- `boolean done`
- `Instant createdAt`
- `Instant updatedAt`
