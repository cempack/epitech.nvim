#include "../../include/my.h"

void my_sort_int_array(int *tab, int size)
{
    int i = 1;
    int j;
    int value;

    while (i < size) {
        value = tab[i];
        j = i - 1;
        while (j >= 0 && tab[j] > value) {
            tab[j + 1] = tab[j];
            j--;
        }
        tab[j + 1] = value;
        i++;
    }
}
