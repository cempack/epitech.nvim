#include <limits.h>
#include "../../include/my.h"

int my_find_prime_sup(int nb)
{
    int const first_prime = 2;

    if (nb <= first_prime) {
        return first_prime;
    }
    while (!my_is_prime(nb)) {
        if (nb == INT_MAX) {
            return 0;
        }
        nb++;
    }
    return nb;
}
