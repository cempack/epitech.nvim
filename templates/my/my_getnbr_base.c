#include <limits.h>
#include "../../include/my.h"

static int get_digit_value(char c, char const *base)
{
    int i = 0;

    while (base[i] != '\0') {
        if (base[i] == c) {
            return i;
        }
        i++;
    }
    return -1;
}

int my_getnbr_base(char const *str, char const *base)
{
    long const radix = my_strlen(base);
    long result = 0;
    int sign = 1;
    int i = 0;

    while (str[i] == '-' || str[i] == '+') {
        sign = str[i] == '-' ? -sign : sign;
        i++;
    }
    while (radix > 1 && get_digit_value(str[i], base) >= 0) {
        result = result * radix + get_digit_value(str[i], base);
        if (result * sign > INT_MAX || result * sign < INT_MIN) {
            return 0;
        }
        i++;
    }
    return (int)(result * sign);
}
