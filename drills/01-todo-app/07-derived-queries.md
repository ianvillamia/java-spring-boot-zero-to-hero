---
id: todo-07-derived-queries
title: Derived queries
track: 01-todo-app
order: 7
---

## Task

Add two derived query methods to TodoRepository: one that returns every todo that is not done, and one that searches titles, ignoring case, one page at a time.

## Hint

findBy...False returning a List, and findBy...ContainingIgnoreCase taking a Pageable and returning a Page.

## Answer

```java
public interface TodoRepository extends JpaRepository<Todo, Long> {

    List<Todo> findByDoneFalse();

    Page<Todo> findByTitleContainingIgnoreCase(String title, Pageable pageable);
}
```

## Blanks

- `findByDoneFalse`
- `Page<Todo>`
- `findByTitleContainingIgnoreCase`
- `Pageable pageable`
