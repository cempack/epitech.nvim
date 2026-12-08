#include "../../include/my.h"

static void put_digits(long nb, char const *base, long radix)
{
    if (nb >= radix) {
        put_digits(nb / radix, base, radix);
    }
    my_putchar(base[nb % radix]);
}

int my_putnbr_base(int nbr, char const *base)
{
    long const radix = my_strlen(base);
    long nb = nbr;

    if (radix <= 1) {
        return 0;
    }
    if (nb < 0) {
        my_putchar('-');
        nb = -nb;
    }
    put_digits(nb, base, radix);
    return 0;
}
