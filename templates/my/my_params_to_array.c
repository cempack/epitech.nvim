#include <stdlib.h>
#include "../../include/info_param.h"
#include "../../include/my.h"

static int fill_param(struct info_param *param, char *arg)
{
    param->length = my_strlen(arg);
    param->str = arg;
    param->copy = my_strdup(arg);
    param->word_array = my_str_to_word_array(arg, ' ');
    return param->copy != NULL && param->word_array != NULL;
}

struct info_param *my_params_to_array(int ac, char **av)
{
    struct info_param *params = malloc(sizeof(struct info_param) * (ac + 1));
    int i = 0;

    if (params == NULL) {
        return NULL;
    }
    while (i < ac) {
        if (!fill_param(&params[i], av[i])) {
            return NULL;
        }
        i++;
    }
    params[i].str = NULL;
    return params;
}
