#include "../../include/my.h"

int my_print_params(int ac, char **av)
{
    int i = 0;

    while (i < ac) {
        my_putstr(av[i]);
        my_putchar('\n');
        i++;
    }
    return 0;
}
