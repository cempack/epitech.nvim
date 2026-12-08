static int double_it(int x)
{
    return x * 2;
}

int (*pick(int key, int fallback, int other, int last, int extra))(int)
{
    return key + fallback + other + last + extra > 0 ? &double_it : 0;
}

int (handler)(char *str)
{
    return str[0];
}
