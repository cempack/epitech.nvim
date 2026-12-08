int run(int x)
{
    int n = 0;

    if (x == 1) { n++; n += 2; }
    else if (x == 2) { n--; }
    else if (x == 3) {
        n = 3; n *= 2;
    } else { n = 0; }
    return n;
}
