#include <limits.h>
#include "../../include/my.h"

int my_getnbr(char const *str)
{
    int i = 0;
    long result = 0;
    int sign = 1;

    while (str[i] == '-' || str[i] == '+') {
        if (str[i] == '-') {
            sign = -sign;
        }
        i++;
    }
    while (str[i] >= '0' && str[i] <= '9') {
        result = result * 10 + (str[i] - '0');
        if (result * sign > INT_MAX || result * sign < INT_MIN) {
            return 0;
        }
        i++;
    }
    return (int)(result * sign);
}
