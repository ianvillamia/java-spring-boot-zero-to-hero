---
id: todo-34-datajpa-test
title: "@DataJpaTest repository test"
track: 01-todo-app
order: 34
---

## Task

Write a JPA slice test for TodoRepository, starting with the Spring Boot 4 import for @DataJpaTest. Save one open and one finished todo, and check that findByDoneFalse returns only the open one.

## Hint

@DataJpaTest on the class, an autowired TodoRepository, saveAll, then AssertJ's extracting on the titles.

## Answer

```java
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;

@DataJpaTest
class TodoRepositoryTest {

    @Autowired
    private TodoRepository todoRepository;

    @Test
    void findByDoneFalseReturnsOnlyOpenTodos() {
        Todo open = new Todo("Write tests", null);
        Todo finished = new Todo("Ship it", null);
        finished.setDone(true);
        todoRepository.saveAll(List.of(open, finished));

        List<Todo> result = todoRepository.findByDoneFalse();

        assertThat(result).extracting(Todo::getTitle).containsExactly("Write tests");
    }
}
```

## Blanks

- `org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest`
- `@DataJpaTest`
- `@Autowired`
- `saveAll`
- `findByDoneFalse`
- `extracting(Todo::getTitle)`
