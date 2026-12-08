#include <stddef.h>
#include "../../include/info_param.h"
#include "../../include/my.h"

int my_show_param_array(struct info_param const *par)
{
    int i = 0;

    while (par[i].str != NULL) {
        my_putstr(par[i].str);
        my_putchar('\n');
        my_put_nbr(par[i].length);
        my_putchar('\n');
        my_show_word_array(par[i].word_array);
        i++;
    }
    return 0;
}
