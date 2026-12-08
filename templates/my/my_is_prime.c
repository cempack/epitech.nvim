#include "../../include/my.h"

int my_is_prime(int nb)
{
    int const first_prime = 2;
    int i = first_prime;

    if (nb <= 1) {
        return 0;
    }
    while (i <= nb / i) {
        if (nb % i == 0) {
            return 0;
        }
        i++;
    }
    return 1;
}
