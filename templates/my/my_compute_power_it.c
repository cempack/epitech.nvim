#include <limits.h>
#include "../../include/my.h"

int my_compute_power_it(int nb, int p)
{
    long result = 1;

    if (p < 0) {
        return 0;
    }
    while (p > 0) {
        result = result * nb;
        if (result > INT_MAX || result < INT_MIN) {
            return 0;
        }
        p--;
    }
    return (int)result;
}
