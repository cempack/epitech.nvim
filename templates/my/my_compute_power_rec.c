#include <limits.h>
#include "../../include/my.h"

int my_compute_power_rec(int nb, int p)
{
    long result;

    if (p < 0) {
        return 0;
    }
    if (p == 0) {
        return 1;
    }
    result = (long)nb * my_compute_power_rec(nb, p - 1);
    if (result > INT_MAX || result < INT_MIN) {
        return 0;
    }
    return (int)result;
}
