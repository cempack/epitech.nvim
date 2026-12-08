int g;

void swap(int a, int g2)
{
    if (a) { int t = a; a = g2; g2 = t; }
}

int keep(int n)
{
    int x;

    x = n; { int y = 2; x = y; }
    return x;
}

struct point { int x; int y; };

int split(void)
{
    struct point { int x; int y; } a, b;

    a.x = 1;
    b.x = 2;
    return a.x + b.x;
}

int shadow(void)
{
    g = 1;
    {
        int g = 2;

        return g;
    }
}

int loops(int n)
{
    int total = 0;

    for (int i = 0; i < n; i++) {
        total += i;
    }
    if (n) {
        int i = n;

        total += i;
    }
    return total;
}

int fine(int n)
{
    n++;
    int k = n;

    return k;
}
