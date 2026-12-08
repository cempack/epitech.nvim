#include <stdlib.h>
#include "../../include/my.h"

static int is_word_char(char c, char sep)
{
    if (c == sep || c == '\0') {
        return 0;
    }
    return sep != ' ' || c != '\t';
}

static int count_words(char const *src, char sep)
{
    int i = 0;
    int count = 0;

    while (src[i] != '\0') {
        if (is_word_char(src[i], sep)
            && (i == 0 || !is_word_char(src[i - 1], sep))) {
            count++;
        }
        i++;
    }
    return count;
}

static char *copy_word(char const *src, char sep)
{
    int length = 0;
    char *word;

    while (is_word_char(src[length], sep)) {
        length++;
    }
    word = malloc(sizeof(char) * (length + 1));
    if (word == NULL) {
        return NULL;
    }
    my_strncpy(word, src, length);
    word[length] = '\0';
    return word;
}

static char **free_words(char **words, int count)
{
    int i = 0;

    while (i < count) {
        free(words[i]);
        i++;
    }
    free(words);
    return NULL;
}

char **my_str_to_word_array(char const *src, char sep)
{
    char **words = malloc(sizeof(char *) * (count_words(src, sep) + 1));
    int word = 0;
    int i = 0;

    if (words == NULL) {
        return NULL;
    }
    while (src[i] != '\0') {
        if (is_word_char(src[i], sep)
            && (i == 0 || !is_word_char(src[i - 1], sep))) {
            words[word] = copy_word(&src[i], sep);
            if (words[word] == NULL) {
                return free_words(words, word);
            }
            word++;
        }
        i++;
    }
    words[word] = NULL;
    return words;
}
