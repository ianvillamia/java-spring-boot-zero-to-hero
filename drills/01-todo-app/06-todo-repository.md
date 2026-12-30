---
id: todo-06-todo-repository
title: TodoRepository
track: 01-todo-app
order: 6
---

## Task

Write the Spring Data repository for Todo, whose id is a Long. It needs no methods of its own yet: save, findById, findAll and deleteById come for free.

## Hint

An interface that extends JpaRepository with the entity type and the id type.

## Answer

```java
package com.example.todo.todo;

import org.springframework.data.jpa.repository.JpaRepository;

public interface TodoRepository extends JpaRepository<Todo, Long> {
}
```

## Blanks

- `interface`
- `JpaRepository<Todo, Long>`
