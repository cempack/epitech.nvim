#include <stdlib.h>
#include "../../include/my.h"

int my_sort_params(int ac, char **av)
{
    char **sorted = malloc(sizeof(char *) * (ac + 1));
    int i = 0;

    if (sorted == NULL) {
        return 84;
    }
    while (i < ac) {
        sorted[i] = av[i];
        i++;
    }
    sorted[ac] = NULL;
    my_sort_word_array(sorted);
    my_show_word_array(sorted);
    free(sorted);
    return 0;
}
