---
id: todo-27-put-update
title: PUT update
track: 01-todo-app
order: 27
---

## Task

Add PUT /todos/{id}, which replaces a todo with the validated body and returns the updated todo.

## Hint

@PutMapping with the {id} path, @PathVariable, and @Valid on the @RequestBody.

## Answer

```java
@PutMapping("/{id}")
public TodoResponse update(@PathVariable Long id, @Valid @RequestBody UpdateTodoRequest request) {
    return todoService.update(id, request);
}
```

## Blanks

- `@PutMapping("/{id}")`
- `@PathVariable`
- `@Valid @RequestBody`
