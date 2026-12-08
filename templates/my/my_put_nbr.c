#include "../../include/my.h"

int my_put_nbr(int nb)
{
    long n = nb;

    if (n < 0) {
        my_putchar('-');
        n = -n;
    }
    if (n / 10 > 0) {
        my_put_nbr(n / 10);
    }
    my_putchar('0' + n % 10);
    return 0;
}
