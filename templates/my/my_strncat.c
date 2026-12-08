#include "../../include/my.h"

char *my_strncat(char *dest, char const *src, int nb)
{
    char *end = &dest[my_strlen(dest)];
    int i = 0;

    while (i < nb && src[i] != '\0') {
        end[i] = src[i];
        i++;
    }
    end[i] = '\0';
    return dest;
}
