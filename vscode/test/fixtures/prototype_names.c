int valueOf(char *buf);
int constructor(char const *str);

int run(char *buf)
{
    return valueOf(buf);
}

int measure(char *str)
{
    int n = constructor(str);

    return n;
}

int toString(char *s, int i)
{
    s[i++] = 'a';
    return i;
}

int hasOwnProperty(char *s)
{
    return s[0];
}
