---
id: todo-25-get-by-id
title: GET by id
track: 01-todo-app
order: 25
---

## Task

Add GET /todos/{id}, which returns one todo. A missing id becomes a 404 through TodoNotFoundException, so the method has no error handling of its own.

## Hint

@GetMapping with the {id} path, and @PathVariable on the parameter.

## Answer

```java
@GetMapping("/{id}")
public TodoResponse findById(@PathVariable Long id) {
    return todoService.findById(id);
}
```

## Blanks

- `@GetMapping("/{id}")`
- `@PathVariable`
