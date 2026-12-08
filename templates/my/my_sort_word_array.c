#include "../../include/my.h"

int my_sort_word_array(char **tab)
{
    return my_advanced_sort_word_array(tab, &my_strcmp);
}
