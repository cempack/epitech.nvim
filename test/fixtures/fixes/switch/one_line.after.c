int run(int x)
{
    int n = 0;

    switch (x) {
        case 1:
            n++;
            n += 2;
            break;
        case 2:
            n--;
            break;
        case 3:
            n = 3;
            n *= 2;
            break;
        default:
            n = 0;
            break;
    }
    return n;
}
