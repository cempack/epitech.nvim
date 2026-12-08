#include <limits.h>
#include "../../include/my.h"

int my_compute_factorial_it(int nb)
{
    int result = 1;

    if (nb < 0) {
        return 0;
    }
    while (nb > 1) {
        if (result > INT_MAX / nb) {
            return 0;
        }
        result = result * nb;
        nb--;
    }
    return result;
}
