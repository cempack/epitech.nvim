#include <stddef.h>
#include "../../include/my.h"

int my_advanced_sort_word_array(char **tab,
    int (*cmp)(char const *, char const *))
{
    int i = 1;
    int j;
    char *word;

    while (tab[0] != NULL && tab[i] != NULL) {
        word = tab[i];
        j = i - 1;
        while (j >= 0 && cmp(tab[j], word) > 0) {
            tab[j + 1] = tab[j];
            j--;
        }
        tab[j + 1] = word;
        i++;
    }
    return 0;
}
