---
id: todo-29-delete
title: DELETE returns 204
track: 01-todo-app
order: 29
---

## Task

Add DELETE /todos/{id}. It deletes the todo and answers 204 No Content with an empty body.

## Hint

@DeleteMapping with the {id} path, @ResponseStatus with NO_CONTENT, and a method that returns nothing.

## Answer

```java
@DeleteMapping("/{id}")
@ResponseStatus(HttpStatus.NO_CONTENT)
public void delete(@PathVariable Long id) {
    todoService.delete(id);
}
```

## Blanks

- `@DeleteMapping("/{id}")`
- `@ResponseStatus(HttpStatus.NO_CONTENT)`
- `void`
