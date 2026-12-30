---
id: todo-18-service-create
title: "Service: create"
track: 01-todo-app
order: 18
---

## Task

Add create to TodoService: turn the request into a Todo, save it, and return the saved todo as a TodoResponse.

## Hint

The mapper's toEntity, the repository's save, then the mapper's toResponse on what save returned.

## Answer

```java
public TodoResponse create(CreateTodoRequest request) {
    Todo saved = todoRepository.save(todoMapper.toEntity(request));
    return todoMapper.toResponse(saved);
}
```

## Blanks

- `todoRepository.save`
- `todoMapper.toEntity`
- `todoMapper.toResponse`
