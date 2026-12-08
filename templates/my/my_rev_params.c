#include "../../include/my.h"

int my_rev_params(int ac, char **av)
{
    int i = ac - 1;

    while (i >= 0) {
        my_putstr(av[i]);
        my_putchar('\n');
        i--;
    }
    return 0;
}
