#include <limits.h>
#include "../../include/my.h"

int my_compute_factorial_rec(int nb)
{
    int sub;

    if (nb < 0) {
        return 0;
    }
    if (nb == 0) {
        return 1;
    }
    sub = my_compute_factorial_rec(nb - 1);
    if (sub == 0 || sub > INT_MAX / nb) {
        return 0;
    }
    return nb * sub;
}
